import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/server/db";
import { collectionAccounts, ledgerEntries, payIns, splitExecutionItems, splitExecutions, transactions } from "@/server/db/schema";
import { ledgerIntegrity, postJournal, userBalances } from "@/server/ledger";
import { handlePaymentWebhook } from "@/server/payins";
import { runSplit } from "@/server/split/execute";
import { reconcileOpenTransfers, retryTransfer } from "@/server/transfers";
import { addBeneficiaryRule, addWalletRule, createTestDb, type FakePaymentProvider, payInEvent, seedUser, transferEvent, useFakeProvider } from "./helpers";

const NAIRA = 100;
let db: Db;
let provider: FakePaymentProvider;

beforeAll(async () => {
  db = await createTestDb();
});
beforeEach(() => {
  provider = useFakeProvider();
});

async function accountNumber(userId: string) {
  const [account] = await db.select().from(collectionAccounts).where(eq(collectionAccounts.userId, userId));
  return account.accountNumber!;
}

/** Deliver a salary pay-in through the webhook handler, like the provider would. */
async function paySalary(userId: string, amountMinor: number, reference = `ref_${Math.random().toString(36).slice(2)}`) {
  const event = payInEvent(provider, { accountNumber: await accountNumber(userId), amountMinor, reference });
  const { payInId } = await handlePaymentWebhook(event.rawBody, event.signature);
  return payInId!;
}

async function transferOf(userId: string) {
  const [txn] = await db.select().from(transactions).where(sql`${transactions.userId} = ${userId} and ${transactions.type} = 'beneficiary_transfer'`);
  return txn;
}

async function agePendingTransfers() {
  await db.update(transactions).set({ updatedAt: new Date(Date.now() - 10 * 60_000) }).where(eq(transactions.type, "beneficiary_transfer"));
}

describe("salary pay-in", () => {
  it("rejects a webhook with a bad signature", async () => {
    const userId = await seedUser(db);
    const event = payInEvent(provider, { accountNumber: await accountNumber(userId), amountMinor: 1000, reference: "forged" });
    await expect(handlePaymentWebhook(event.rawBody, "deadbeef")).rejects.toThrow(/signature/i);
    await expect(handlePaymentWebhook(event.rawBody.replace("1000", "9000"), event.signature)).rejects.toThrow(/signature/i);
    expect((await userBalances(db, userId)).salaryMinor).toBe(0);
  });

  it("credits the salary account once, however many times the provider reports it", async () => {
    const userId = await seedUser(db);
    const first = await paySalary(userId, 600_000 * NAIRA, "dup-ref");
    const second = await paySalary(userId, 600_000 * NAIRA, "dup-ref");
    expect(second).toBe(first);
    expect(await db.select().from(payIns).where(eq(payIns.userId, userId))).toHaveLength(1);
    expect((await userBalances(db, userId)).salaryMinor).toBe(600_000 * NAIRA);
  });
});

describe("split execution", () => {
  it("splits the brief's example and every kobo is accounted for", async () => {
    const userId = await seedUser(db);
    await addBeneficiaryRule(db, userId, { name: "Tithe", method: "percentage", value: 1000, priority: 1 });
    await addBeneficiaryRule(db, userId, { name: "Mother", method: "fixed", value: 100_000 * NAIRA, priority: 2 });
    await addBeneficiaryRule(db, userId, { name: "Brother", method: "fixed", value: 50_000 * NAIRA, priority: 3 });
    const savings = await addWalletRule(db, userId, { name: "Savings", method: "fixed", value: 200_000 * NAIRA, priority: 4 });

    const payInId = await paySalary(userId, 600_000 * NAIRA);
    const result = await runSplit({ payInId, trigger: "auto" });
    expect(result).toMatchObject({ ok: true, created: true });

    const balances = await userBalances(db, userId);
    expect(balances.wallets[savings]).toBe(200_000 * NAIRA);
    expect(balances.salaryMinor).toBe(190_000 * NAIRA);
    expect(balances.inFlightMinor).toBe(0);
    expect(provider.paid.reduce((sum, p) => sum + p.amountMinor, 0)).toBe(210_000 * NAIRA);

    const [execution] = await db.select().from(splitExecutions).where(eq(splitExecutions.payInId, payInId));
    expect(execution.status).toBe("successful");
    expect((await ledgerIntegrity(db)).ok).toBe(true);
  });

  it("never runs twice for the same salary payment", async () => {
    const userId = await seedUser(db);
    await addBeneficiaryRule(db, userId, { name: "Mother", method: "fixed", value: 100 * NAIRA, priority: 1 });
    const payInId = await paySalary(userId, 1000 * NAIRA, "once-only");

    const first = await runSplit({ payInId, trigger: "auto" });
    const second = await runSplit({ payInId, trigger: "manual", userId });
    await paySalary(userId, 1000 * NAIRA, "once-only"); // provider redelivers the pay-in
    const third = await runSplit({ payInId, trigger: "auto" });

    expect(first).toMatchObject({ ok: true, created: true });
    expect(second).toMatchObject({ ok: true, created: false });
    expect(third).toMatchObject({ ok: true, created: false });
    expect(provider.paid).toHaveLength(1);
    expect((await userBalances(db, userId)).salaryMinor).toBe(900 * NAIRA);

    // And the database itself refuses a second execution for the payment.
    await expect(
      db.insert(splitExecutions).values({ reference: "ex_duplicate", userId, payInId, trigger: "manual", salaryMinor: 1, availableMinor: 1 }),
    ).rejects.toThrow();
  });

  it("runs only once when two runs for the same pay-in start at the same moment", async () => {
    const userId = await seedUser(db);
    await addBeneficiaryRule(db, userId, { name: "Mother", method: "fixed", value: 100 * NAIRA, priority: 1 });
    const payInId = await paySalary(userId, 1000 * NAIRA);

    const results = await Promise.all([runSplit({ payInId, trigger: "auto" }), runSplit({ payInId, trigger: "manual", userId })]);

    expect(results.filter((r) => r.ok && r.created)).toHaveLength(1);
    expect(await db.select().from(splitExecutions).where(eq(splitExecutions.payInId, payInId))).toHaveLength(1);
    expect(provider.paid).toHaveLength(1);
    expect((await userBalances(db, userId)).salaryMinor).toBe(900 * NAIRA);
  });

  it("takes percentages of the original pay-in, even after earlier rules have run", async () => {
    const userId = await seedUser(db);
    await addWalletRule(db, userId, { name: "Rent", method: "fixed", value: 600 * NAIRA, priority: 1 });
    await addWalletRule(db, userId, { name: "Savings", method: "percentage", value: 3000, priority: 2 }); // 30%
    await addWalletRule(db, userId, { name: "Travel", method: "percentage", value: 5000, priority: 3 }); // 50%
    const payInId = await paySalary(userId, 1000 * NAIRA);
    const result = await runSplit({ payInId, trigger: "auto" });
    if (!result.ok) throw new Error("expected a run");

    const items = await db.select().from(splitExecutionItems).where(eq(splitExecutionItems.executionId, result.executionId));
    const byName = (name: string) => items.find((i) => i.ruleName === name)!;
    // 30% of the 1,000 received (300), not 30% of the 400 left after rent (120).
    expect(byName("Savings")).toMatchObject({ outcome: "allocated", requestedMinor: 300 * NAIRA, allocatedMinor: 300 * NAIRA });
    // 50% of 1,000 is 500, but only 100 is left: skipped whole, not part-paid.
    expect(byName("Travel")).toMatchObject({ outcome: "skipped", requestedMinor: 500 * NAIRA, allocatedMinor: 0, availableBeforeMinor: 100 * NAIRA });
    expect((await userBalances(db, userId)).salaryMinor).toBe(100 * NAIRA);
  });

  it("breaks a priority tie in favour of the rule created first, not the one inserted first", async () => {
    const userId = await seedUser(db);
    // Inserted first, but created later.
    const newer = await addWalletRule(db, userId, { name: "Newer", method: "fixed", value: 700 * NAIRA, priority: 2, createdAt: new Date("2026-06-02T00:00:00Z") });
    const older = await addWalletRule(db, userId, { name: "Older", method: "fixed", value: 700 * NAIRA, priority: 2, createdAt: new Date("2026-06-01T00:00:00Z") });
    const payInId = await paySalary(userId, 1000 * NAIRA);
    const result = await runSplit({ payInId, trigger: "auto" });
    if (!result.ok) throw new Error("expected a run");

    const items = await db.select().from(splitExecutionItems).where(eq(splitExecutionItems.executionId, result.executionId));
    expect(items.find((i) => i.ruleName === "Older")).toMatchObject({ outcome: "allocated", allocatedMinor: 700 * NAIRA });
    expect(items.find((i) => i.ruleName === "Newer")).toMatchObject({ outcome: "skipped", skipReason: "insufficient_funds" });
    const balances = await userBalances(db, userId);
    expect(balances.wallets[older]).toBe(700 * NAIRA);
    expect(balances.wallets[newer] ?? 0).toBe(0);
  });

  it("skips what it cannot fund, records why, and leaves the remainder", async () => {
    const userId = await seedUser(db);
    await addWalletRule(db, userId, { name: "Rent", method: "fixed", value: 700 * NAIRA, priority: 1 });
    await addWalletRule(db, userId, { name: "Travel", method: "fixed", value: 400 * NAIRA, priority: 2 });
    const payInId = await paySalary(userId, 1000 * NAIRA);
    const result = await runSplit({ payInId, trigger: "auto" });
    if (!result.ok) throw new Error("expected a run");

    const items = await db.select().from(splitExecutionItems).where(eq(splitExecutionItems.executionId, result.executionId));
    const travel = items.find((i) => i.ruleName === "Travel")!;
    expect(travel).toMatchObject({ outcome: "skipped", skipReason: "insufficient_funds", requestedMinor: 400 * NAIRA, availableBeforeMinor: 300 * NAIRA });
    const [execution] = await db.select().from(splitExecutions).where(eq(splitExecutions.id, result.executionId));
    expect(execution.status).toBe("partially_completed");
    expect((await userBalances(db, userId)).salaryMinor).toBe(300 * NAIRA);
  });

  it("does not disburse for a user who has not passed KYC", async () => {
    const userId = await seedUser(db, { kycStatus: "in_progress" });
    await addBeneficiaryRule(db, userId, { name: "Mother", method: "fixed", value: 100 * NAIRA, priority: 1 });
    const payInId = await paySalary(userId, 1000 * NAIRA);
    expect(await runSplit({ payInId, trigger: "manual", userId })).toEqual({ ok: false, blocker: "kyc_required" });
    expect(provider.transferCalls).toBe(0);
    expect((await userBalances(db, userId)).salaryMinor).toBe(1000 * NAIRA);
  });

  it("will not run one user's pay-in on behalf of another", async () => {
    const owner = await seedUser(db);
    const other = await seedUser(db);
    await addWalletRule(db, owner, { name: "Savings", method: "fixed", value: 100, priority: 1 });
    const payInId = await paySalary(owner, 1000);
    expect(await runSplit({ payInId, trigger: "manual", userId: other })).toEqual({ ok: false, blocker: "nothing_to_split" });
  });
});

describe("beneficiary transfers", () => {
  async function userWithOneTransfer(mode: FakePaymentProvider["mode"]) {
    const userId = await seedUser(db);
    await addBeneficiaryRule(db, userId, { name: "Mother", method: "fixed", value: 400 * NAIRA, priority: 1 });
    provider.mode = mode;
    const payInId = await paySalary(userId, 1000 * NAIRA);
    const result = await runSplit({ payInId, trigger: "auto" });
    if (!result.ok) throw new Error("expected a run");
    return { userId, executionId: result.executionId };
  }
  const executionStatus = async (id: string) => (await db.select().from(splitExecutions).where(eq(splitExecutions.id, id)))[0].status;

  it("holds the funds while pending and settles exactly once on duplicate webhooks", async () => {
    const { userId, executionId } = await userWithOneTransfer("pending");
    let balances = await userBalances(db, userId);
    expect(balances).toMatchObject({ salaryMinor: 600 * NAIRA, inFlightMinor: 400 * NAIRA });
    expect(await executionStatus(executionId)).toBe("pending");

    const txn = await transferOf(userId);
    const event = transferEvent(provider, txn.providerReference!, "success");
    await handlePaymentWebhook(event.rawBody, event.signature);
    await handlePaymentWebhook(event.rawBody, event.signature);

    balances = await userBalances(db, userId);
    expect(balances).toMatchObject({ salaryMinor: 600 * NAIRA, inFlightMinor: 0 });
    expect((await transferOf(userId)).status).toBe("success");
    expect(await executionStatus(executionId)).toBe("successful");
    expect(await db.select().from(ledgerEntries).where(eq(ledgerEntries.transactionId, txn.id))).toHaveLength(4); // hold + settle
    expect((await ledgerIntegrity(db)).ok).toBe(true);
  });

  it("returns the money when a transfer fails, and a late 'failed' cannot undo a success", async () => {
    const { userId, executionId } = await userWithOneTransfer("fail");
    expect(await userBalances(db, userId)).toMatchObject({ salaryMinor: 1000 * NAIRA, inFlightMinor: 0 });
    expect((await transferOf(userId)).status).toBe("failed");
    expect(await executionStatus(executionId)).toBe("failed");

    // Retry: a new attempt with a new reference, which succeeds.
    provider.mode = "success";
    const failed = await transferOf(userId);
    await retryTransfer(userId, failed.id);
    const retried = await transferOf(userId);
    expect(retried).toMatchObject({ status: "success", attempt: 2 });
    expect(retried.providerReference).not.toBe(failed.providerReference);
    expect(provider.paid).toHaveLength(1);
    expect(await executionStatus(executionId)).toBe("successful");

    // Out-of-order event for the settled attempt, and a stale one for the old attempt.
    for (const reference of [retried.providerReference!, failed.providerReference!]) {
      const stale = transferEvent(provider, reference, "failed");
      await handlePaymentWebhook(stale.rawBody, stale.signature);
    }
    expect((await transferOf(userId)).status).toBe("success");
    expect(await userBalances(db, userId)).toMatchObject({ salaryMinor: 600 * NAIRA, inFlightMinor: 0 });
    await expect(retryTransfer(userId, retried.id)).rejects.toThrow(/Only a failed transfer/);
  });

  it("treats a timeout as unknown, reconciles with the provider, and pays once", async () => {
    // The provider accepted the transfer, but we never saw the response.
    const { userId } = await userWithOneTransfer("timeout_after_accepting");
    expect((await transferOf(userId)).status).toBe("pending");
    expect((await userBalances(db, userId)).inFlightMinor).toBe(400 * NAIRA);

    const txn = await transferOf(userId);
    provider.complete(txn.providerReference!, "success");
    await agePendingTransfers();
    await reconcileOpenTransfers();
    await reconcileOpenTransfers();

    expect((await transferOf(userId)).status).toBe("success");
    expect(provider.paid).toHaveLength(1);
    expect((await userBalances(db, userId)).inFlightMinor).toBe(0);
  });

  it("re-sends the same reference when the provider never received the transfer", async () => {
    const { userId } = await userWithOneTransfer("timeout_before_accepting");
    const before = await transferOf(userId);
    expect(before.status).toBe("pending");
    expect(provider.paid).toHaveLength(0);

    provider.mode = "success";
    await agePendingTransfers();
    await reconcileOpenTransfers();

    const after = await transferOf(userId);
    expect(after.status).toBe("success");
    expect(provider.paid).toEqual([{ reference: before.providerReference, amountMinor: 400 * NAIRA }]);
  });

  it("fails cleanly when the provider rejects the request outright", async () => {
    const { userId } = await userWithOneTransfer("reject");
    const txn = await transferOf(userId);
    expect(txn.status).toBe("failed");
    expect(txn.failureReason).toMatch(/balance is not enough/);
    expect((await userBalances(db, userId)).salaryMinor).toBe(1000 * NAIRA);
  });

  it("puts the money back when the provider reverses a completed transfer", async () => {
    const { userId } = await userWithOneTransfer("success");
    const txn = await transferOf(userId);
    const event = transferEvent(provider, txn.providerReference!, "reversed");
    await handlePaymentWebhook(event.rawBody, event.signature);
    await handlePaymentWebhook(event.rawBody, event.signature);
    expect((await transferOf(userId)).status).toBe("reversed");
    expect((await userBalances(db, userId)).salaryMinor).toBe(1000 * NAIRA);
    expect((await ledgerIntegrity(db)).ok).toBe(true);
  });
});

describe("ledger guards in the database", () => {
  it("refuses to change or delete an entry", async () => {
    await expect(db.update(ledgerEntries).set({ amountMinor: 1 })).rejects.toThrow();
    await expect(db.delete(ledgerEntries)).rejects.toThrow();
  });

  it("refuses an unbalanced journal, in code and at commit", async () => {
    const [entry] = await db.select().from(ledgerEntries).limit(1);
    const line = { accountId: entry.accountId, amountMinor: 500 };
    await expect(
      postJournal(db, { transactionId: entry.transactionId, memo: "bad", lines: [{ ...line, direction: "debit" }, { ...line, amountMinor: 499, direction: "credit" }] }),
    ).rejects.toThrow(/Unbalanced/);
    await expect(
      db.transaction((tx) => tx.insert(ledgerEntries).values({ ...line, journalId: crypto.randomUUID(), transactionId: entry.transactionId, direction: "debit", memo: "one-sided" })),
    ).rejects.toThrow();
    expect((await ledgerIntegrity(db)).ok).toBe(true);
  });
});
