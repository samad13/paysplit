import { and, asc, eq, gt, isNull, notExists, sql } from "drizzle-orm";
import { CURRENCY, formatBps, formatMoney } from "@/lib/money";
import { db, type Db } from "../db";
import {
  beneficiaries,
  payIns,
  profiles,
  splitExecutionItems,
  splitExecutions,
  splitRules,
  transactions,
  wallets,
} from "../db/schema";
import { accountFor, balanceOf, lockUser, move } from "../ledger";
import { audit, log, newReference } from "../support";
import { dispatchTransfer } from "../transfers";
import { planSplit, type PlannedItem } from "./allocate";
import { refreshExecutionStatus } from "./status";

export type SplitBlocker = "kyc_required" | "no_active_rules" | "nothing_to_split";
export type RunResult =
  | { ok: true; executionId: string; created: boolean }
  | { ok: false; blocker: SplitBlocker };

type RunnableRule = {
  id: string;
  name: string;
  destinationType: "wallet" | "beneficiary";
  walletId: string | null;
  beneficiaryId: string | null;
  destinationName: string;
  method: "fixed" | "percentage";
  value: number;
  priority: number;
  createdAt: Date;
};

/** Active rules whose destination still exists, in the order the engine runs them. */
export async function loadRunnableRules(tx: Db, userId: string): Promise<RunnableRule[]> {
  const rows = await tx
    .select({ rule: splitRules, walletName: wallets.name, walletArchived: wallets.archivedAt, beneficiaryName: beneficiaries.name, beneficiaryArchived: beneficiaries.archivedAt })
    .from(splitRules)
    .leftJoin(wallets, eq(wallets.id, splitRules.walletId))
    .leftJoin(beneficiaries, eq(beneficiaries.id, splitRules.beneficiaryId))
    .where(and(eq(splitRules.userId, userId), eq(splitRules.status, "active"), isNull(splitRules.deletedAt)))
    .orderBy(asc(splitRules.priority), asc(splitRules.createdAt));

  return rows
    .filter((r) => (r.rule.destinationType === "wallet" ? r.walletName && !r.walletArchived : r.beneficiaryName && !r.beneficiaryArchived))
    .map((r) => ({
      id: r.rule.id,
      name: r.rule.name,
      destinationType: r.rule.destinationType,
      walletId: r.rule.walletId,
      beneficiaryId: r.rule.beneficiaryId,
      destinationName: (r.rule.destinationType === "wallet" ? r.walletName : r.beneficiaryName)!,
      method: r.rule.method,
      value: r.rule.value,
      priority: r.rule.priority,
      createdAt: r.rule.createdAt,
    }));
}

/** Salary payments that have not been split yet, oldest first. */
export function unsplitPayIns(tx: Db, userId: string) {
  return tx
    .select()
    .from(payIns)
    .where(and(eq(payIns.userId, userId), notExists(tx.select({ one: sql`1` }).from(splitExecutions).where(eq(splitExecutions.payInId, payIns.id)))))
    .orderBy(asc(payIns.receivedAt));
}

export type SplitPreview = {
  payInId: string;
  salaryMinor: number;
  availableMinor: number;
  remainderMinor: number;
  items: (PlannedItem & { ruleName: string; destinationName: string; destinationType: "wallet" | "beneficiary"; rule: string })[];
};

/** What "Run now" would do, computed with the same engine and without writing anything. */
export async function previewSplit(userId: string): Promise<SplitPreview | { blocker: SplitBlocker }> {
  const [profile] = await db().select().from(profiles).where(eq(profiles.id, userId));
  if (profile?.kycStatus !== "approved") return { blocker: "kyc_required" };
  const [payIn] = await unsplitPayIns(db(), userId).limit(1);
  if (!payIn) return { blocker: "nothing_to_split" };
  const rules = await loadRunnableRules(db(), userId);
  if (rules.length === 0) return { blocker: "no_active_rules" };

  const salaryBalance = await balanceOf(db(), await accountFor(db(), { kind: "salary", userId }));
  const availableMinor = Math.min(payIn.amountMinor, Math.max(salaryBalance, 0));
  const plan = planSplit({ salaryMinor: payIn.amountMinor, availableMinor, rules });
  const byId = new Map(rules.map((r) => [r.id, r]));
  return {
    payInId: payIn.id,
    salaryMinor: payIn.amountMinor,
    availableMinor,
    remainderMinor: plan.remainderMinor,
    items: plan.items.map((item) => {
      const rule = byId.get(item.ruleId)!;
      return {
        ...item,
        ruleName: rule.name,
        destinationName: rule.destinationName,
        destinationType: rule.destinationType,
        rule: rule.method === "fixed" ? formatMoney(rule.value) : `${formatBps(rule.value)} of salary`,
      };
    }),
  };
}

/**
 * Split one salary payment.
 *
 * Everything that decides and records the split happens in ONE database
 * transaction, under the user's lock: the plan, the execution record, the
 * wallet movements and the holds for payouts. The unique constraint on
 * `split_executions.pay_in_id` makes a second run for the same payment
 * impossible, whether it comes from a duplicate webhook, the scheduler, or
 * the user pressing "Run now" at the same moment.
 *
 * Calls to the payment provider happen afterwards, outside the transaction.
 * If the process dies in between, the holds are already recorded and the
 * reconciliation job picks the transfers up.
 */
export async function runSplit(input: { payInId: string; trigger: "auto" | "manual"; userId?: string }): Promise<RunResult> {
  const outcome = await db().transaction(async (tx) => {
    const [payIn] = await tx.select().from(payIns).where(eq(payIns.id, input.payInId));
    if (!payIn || (input.userId && payIn.userId !== input.userId)) return { ok: false as const, blocker: "nothing_to_split" as const };
    const userId = payIn.userId;
    await lockUser(tx, userId);

    const [existing] = await tx.select({ id: splitExecutions.id }).from(splitExecutions).where(eq(splitExecutions.payInId, payIn.id));
    if (existing) return { ok: true as const, executionId: existing.id, created: false, transferIds: [] as string[] };

    const [profile] = await tx.select().from(profiles).where(eq(profiles.id, userId));
    if (profile.kycStatus !== "approved") return { ok: false as const, blocker: "kyc_required" as const };
    const rules = await loadRunnableRules(tx, userId);
    if (rules.length === 0) return { ok: false as const, blocker: "no_active_rules" as const };

    const salary = await accountFor(tx, { kind: "salary", userId });
    const clearing = await accountFor(tx, { kind: "transfer_clearing", userId });
    const salaryBalance = await balanceOf(tx, salary);
    const availableMinor = Math.min(payIn.amountMinor, Math.max(salaryBalance, 0));
    const plan = planSplit({ salaryMinor: payIn.amountMinor, availableMinor, rules });

    const [execution] = await tx
      .insert(splitExecutions)
      .values({ reference: newReference("ex"), userId, payInId: payIn.id, trigger: input.trigger, salaryMinor: payIn.amountMinor, availableMinor })
      .returning();

    const transferIds: string[] = [];
    const byId = new Map(rules.map((r) => [r.id, r]));
    for (const item of plan.items) {
      const rule = byId.get(item.ruleId)!;
      let transactionId: string | null = null;

      if (item.outcome === "allocated") {
        const reference = newReference("ps");
        const isWallet = rule.destinationType === "wallet";
        const [txn] = await tx
          .insert(transactions)
          .values({
            userId,
            reference,
            type: isWallet ? "wallet_allocation" : "beneficiary_transfer",
            // A wallet allocation is internal and final. A payout is pending until the provider confirms it.
            status: isWallet ? "success" : "pending",
            amountMinor: item.allocatedMinor,
            currency: CURRENCY,
            description: `${rule.name} (salary split)`,
            sourceLabel: "Salary account",
            destinationLabel: rule.destinationName,
            walletId: rule.walletId,
            beneficiaryId: rule.beneficiaryId,
            executionId: execution.id,
            providerReference: isWallet ? null : `${reference}_a1`,
            settledAt: isWallet ? new Date() : null,
          })
          .returning({ id: transactions.id });
        transactionId = txn.id;

        if (isWallet) {
          const wallet = await accountFor(tx, { kind: "wallet", userId, walletId: rule.walletId! });
          await move(tx, { transactionId, memo: "Split allocation to wallet", from: salary, to: wallet, amountMinor: item.allocatedMinor });
        } else {
          await move(tx, { transactionId, memo: "Split payout: funds held", from: salary, to: clearing, amountMinor: item.allocatedMinor });
          transferIds.push(transactionId);
        }
      }

      await tx.insert(splitExecutionItems).values({
        executionId: execution.id,
        ruleId: rule.id,
        ruleName: rule.name,
        destinationType: rule.destinationType,
        destinationName: rule.destinationName,
        method: rule.method,
        value: rule.value,
        priority: rule.priority,
        requestedMinor: item.requestedMinor,
        allocatedMinor: item.allocatedMinor,
        availableBeforeMinor: item.availableBeforeMinor,
        outcome: item.outcome,
        skipReason: item.skipReason,
        transactionId,
      });
    }

    await audit(tx, {
      userId,
      action: "split.executed",
      entityId: execution.id,
      metadata: { trigger: input.trigger, payInId: payIn.id, allocatedMinor: plan.totalAllocatedMinor, remainderMinor: plan.remainderMinor },
    });
    return { ok: true as const, executionId: execution.id, created: true, transferIds };
  });

  if (!outcome.ok) return outcome;
  if (outcome.created) {
    for (const transactionId of outcome.transferIds) {
      try {
        await dispatchTransfer(transactionId);
      } catch (error) {
        log("error", "split.dispatch_failed", { transactionId, error: String(error) });
      }
    }
    await refreshExecutionStatus(outcome.executionId);
  }
  return { ok: true, executionId: outcome.executionId, created: outcome.created };
}

/**
 * Scheduler catch-up: recent salary payments that should have been split
 * automatically but were not (for example the process died right after the
 * pay-in was recorded). Older unsplit payments are left for the user to run.
 */
export async function runMissedAutoSplits(): Promise<{ ran: number }> {
  const since = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const missed = await db()
    .select({ id: payIns.id })
    .from(payIns)
    .innerJoin(profiles, eq(profiles.id, payIns.userId))
    .where(
      and(
        gt(payIns.receivedAt, since),
        eq(profiles.kycStatus, "approved"),
        notExists(db().select({ one: sql`1` }).from(splitExecutions).where(eq(splitExecutions.payInId, payIns.id))),
      ),
    )
    .limit(50);

  let ran = 0;
  for (const payIn of missed) {
    try {
      const result = await runSplit({ payInId: payIn.id, trigger: "auto" });
      if (result.ok && result.created) ran += 1;
    } catch (error) {
      log("error", "split.catchup_failed", { payInId: payIn.id, error: String(error) });
    }
  }
  return { ran };
}
