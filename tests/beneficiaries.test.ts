import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/server/db";
import { auditLogs, beneficiaries, splitRules, transactions } from "@/server/db/schema";
import { removeBeneficiary } from "@/server/beneficiaries";
import { getBeneficiaries, getTransactions } from "@/server/queries";
import { addBeneficiaryRule, createTestDb, seedUser } from "./helpers";

let db: Db;
beforeAll(async () => {
  db = await createTestDb();
});

async function transferTo(userId: string, beneficiaryId: string, status: "pending" | "retrying" | "success" | "failed") {
  await db.insert(transactions).values({
    userId,
    beneficiaryId,
    reference: `ref_${randomUUID()}`,
    type: "beneficiary_transfer",
    status,
    amountMinor: 40_000,
    currency: "NGN",
    description: "Salary split",
    sourceLabel: "Salary Account",
    destinationLabel: "Mother",
  });
}
const beneficiary = async (id: string) => (await db.select().from(beneficiaries).where(eq(beneficiaries.id, id)))[0];
const ruleOf = async (id: string) => (await db.select().from(splitRules).where(eq(splitRules.beneficiaryId, id)))[0];

describe("removing a beneficiary (FR-12/13)", () => {
  it("archives the beneficiary, soft-deletes its rule and keeps past transfers", async () => {
    const userId = await seedUser(db);
    const id = await addBeneficiaryRule(db, userId, { name: "Mother", method: "fixed", value: 40_000, priority: 1 });
    await transferTo(userId, id, "success");
    await transferTo(userId, id, "failed");

    expect(await removeBeneficiary(db, userId, id)).toEqual({ name: "Mother" });

    expect((await beneficiary(id)).archivedAt).toBeInstanceOf(Date);
    expect(await ruleOf(id)).toMatchObject({ status: "paused", deletedAt: expect.any(Date) });
    expect(await getBeneficiaries(userId)).toHaveLength(0);
    // History is untouched and still listed.
    expect((await getTransactions(userId, { beneficiaryId: id })).total).toBe(2);
    const [entry] = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, id), eq(auditLogs.action, "beneficiary.deleted")));
    expect(entry.userId).toBe(userId);
  });

  it.each(["pending", "retrying"] as const)("is blocked while a transfer is %s, and nothing changes", async (status) => {
    const userId = await seedUser(db);
    const id = await addBeneficiaryRule(db, userId, { name: "Landlord", method: "fixed", value: 40_000, priority: 1 });
    await transferTo(userId, id, status);

    await expect(removeBeneficiary(db, userId, id)).rejects.toThrow("still in progress");
    expect((await beneficiary(id)).archivedAt).toBeNull();
    expect(await ruleOf(id)).toMatchObject({ status: "active", deletedAt: null });
  });

  it("refuses another user's beneficiary as if it did not exist", async () => {
    const owner = await seedUser(db);
    const intruder = await seedUser(db);
    const id = await addBeneficiaryRule(db, owner, { name: "Sister", method: "fixed", value: 40_000, priority: 1 });

    await expect(removeBeneficiary(db, intruder, id)).rejects.toThrow("Beneficiary not found.");
    expect((await beneficiary(id)).archivedAt).toBeNull();
    expect((await ruleOf(id)).deletedAt).toBeNull();
  });

  it("cannot remove the same beneficiary twice", async () => {
    const userId = await seedUser(db);
    const id = await addBeneficiaryRule(db, userId, { name: "Brother", method: "fixed", value: 40_000, priority: 1 });
    await removeBeneficiary(db, userId, id);
    await expect(removeBeneficiary(db, userId, id)).rejects.toThrow("Beneficiary not found.");
  });
});
