import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "./db";
import { beneficiaries, splitRules, transactions } from "./db/schema";
import { lockUser } from "./ledger";
import { audit, UserError } from "./support";

/**
 * Removes a beneficiary (FR-12/13). The beneficiary is archived, not deleted,
 * and its split rule is soft-deleted, so past transfers keep their history and
 * no future run pays it. Only the owner can remove it, and not while a transfer
 * to it is still in flight. Runs under the user's lock, so a split run cannot
 * start a transfer to it at the same moment.
 */
export async function removeBeneficiary(database: Db, userId: string, beneficiaryId: string): Promise<{ name: string }> {
  return database.transaction(async (tx) => {
    await lockUser(tx, userId);
    const [beneficiary] = await tx
      .select({ id: beneficiaries.id, name: beneficiaries.name })
      .from(beneficiaries)
      .where(and(eq(beneficiaries.id, beneficiaryId), eq(beneficiaries.userId, userId), isNull(beneficiaries.archivedAt)));
    // Someone else's beneficiary looks exactly like a missing one.
    if (!beneficiary) throw new UserError("Beneficiary not found.");

    const [inFlight] = await tx
      .select({ id: transactions.id })
      .from(transactions)
      .where(and(eq(transactions.beneficiaryId, beneficiary.id), inArray(transactions.status, ["pending", "retrying"])))
      .limit(1);
    if (inFlight) throw new UserError("A transfer to this beneficiary is still in progress. You can remove them once it completes.");

    const now = new Date();
    await tx.update(beneficiaries).set({ archivedAt: now }).where(eq(beneficiaries.id, beneficiary.id));
    const rules = await tx
      .update(splitRules)
      .set({ deletedAt: now, status: "paused" })
      .where(and(eq(splitRules.beneficiaryId, beneficiary.id), isNull(splitRules.deletedAt)))
      .returning({ id: splitRules.id });
    await audit(tx, { userId, action: "beneficiary.deleted", entityId: beneficiary.id, metadata: { rulesRemoved: rules.length } });
    return { name: beneficiary.name };
  });
}
