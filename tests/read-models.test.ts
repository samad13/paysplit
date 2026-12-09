import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { parseTransactionQuery } from "@/lib/filters";
import type { Db } from "@/server/db";
import { collectionAccounts } from "@/server/db/schema";
import { handlePaymentWebhook } from "@/server/payins";
import { getDashboard, getExecution, getExecutions, getRules, getStatementRows, getTransactions, getWallets } from "@/server/queries";
import { previewSplit, runSplit } from "@/server/split/execute";
import { statementCsv, statementTotals } from "@/server/statement";
import { addBeneficiaryRule, addWalletRule, createTestDb, payInEvent, seedUser, useFakeProvider } from "./helpers";

const NAIRA = 100;
let db: Db;
let userId: string;
let otherUserId: string;
let executionId: string;

beforeAll(async () => {
  db = await createTestDb();
  const provider = useFakeProvider();
  userId = await seedUser(db);
  otherUserId = await seedUser(db);
  await addWalletRule(db, userId, { name: "Savings", method: "percentage", value: 2500, priority: 1 });
  await addBeneficiaryRule(db, userId, { name: "Mother", method: "fixed", value: 300 * NAIRA, priority: 2 });

  const [account] = await db.select().from(collectionAccounts).where(eq(collectionAccounts.userId, userId));
  for (const reference of ["salary-1", "salary-2"]) {
    const event = payInEvent(provider, { accountNumber: account.accountNumber!, amountMinor: 1000 * NAIRA, reference });
    await handlePaymentWebhook(event.rawBody, event.signature);
  }
  const preview = await previewSplit(userId);
  if ("blocker" in preview) throw new Error("expected a preview");
  const result = await runSplit({ payInId: preview.payInId, trigger: "manual", userId });
  if (!result.ok) throw new Error("expected a run");
  executionId = result.executionId;
});

describe("read models", () => {
  it("previews the next unsplit payment with the same numbers the run produces", async () => {
    const preview = await previewSplit(userId);
    if ("blocker" in preview) throw new Error("expected a preview of the second salary");
    expect(preview.items.map((i) => i.allocatedMinor)).toEqual([250 * NAIRA, 300 * NAIRA]);
    expect(preview.remainderMinor).toBe(450 * NAIRA);
    expect(await previewSplit(otherUserId)).toEqual({ blocker: "nothing_to_split" });
  });

  it("builds a dashboard whose figures agree with each other", async () => {
    const dashboard = await getDashboard(userId);
    expect(dashboard.balances.salaryMinor).toBe(1450 * NAIRA); // 2000 in, 550 out
    expect(dashboard.totalWalletMinor).toBe(250 * NAIRA);
    expect(dashboard.month).toEqual({ salaryMinor: 2000 * NAIRA, toWalletsMinor: 250 * NAIRA, toBeneficiariesMinor: 300 * NAIRA });
    expect(dashboard.counts).toEqual({ beneficiaries: 1, activeRules: 2, rules: 2 });
    expect(dashboard.unsplit).toHaveLength(1);
    // Internal allocations are not income: salary + wallets + sent == received.
    expect(dashboard.balances.salaryMinor + dashboard.totalWalletMinor + dashboard.month.toBeneficiariesMinor).toBe(dashboard.month.salaryMinor);
  });

  it("lists executions, rules and wallets", async () => {
    const [execution] = await getExecutions(userId);
    expect(execution).toMatchObject({ status: "successful", toWalletsMinor: 250 * NAIRA, toBeneficiariesMinor: 300 * NAIRA, remainingMinor: 450 * NAIRA });
    const detail = await getExecution(userId, executionId);
    expect(detail!.items.map((i) => i.status)).toEqual(["success", "success"]);
    expect((await getRules(userId)).map((r) => r.destinationName)).toEqual(["Savings", "Mother"]);
    expect((await getWallets(userId))[0]).toMatchObject({ balanceMinor: 250 * NAIRA, rule: { name: "Savings" } });
  });

  it("filters, searches and paginates transactions", async () => {
    expect((await getTransactions(userId)).total).toBe(4);
    expect((await getTransactions(userId, { type: "salary_in" })).total).toBe(2);
    expect((await getTransactions(userId, { search: "mother" })).rows.map((r) => r.type)).toEqual(["beneficiary_transfer"]);
    expect((await getTransactions(userId, { search: "100%" })).total).toBe(0); // wildcard is escaped
    const page2 = await getTransactions(userId, {}, 2, 3);
    expect(page2).toMatchObject({ total: 4, pages: 2 });
    expect(page2.rows).toHaveLength(1);

    const { filters, page } = parseTransactionQuery({ type: "nonsense", status: "success", from: "2020-01-01", page: "-4", walletId: "not-a-uuid" });
    expect(filters).toMatchObject({ type: undefined, status: "success", walletId: undefined });
    expect(page).toBe(1);
  });

  it("never returns another user's records", async () => {
    expect(await getExecution(otherUserId, executionId)).toBeNull();
    expect((await getTransactions(otherUserId)).total).toBe(0);
    expect((await getDashboard(otherUserId)).balances.salaryMinor).toBe(0);
  });

  it("produces a statement that reconciles with the ledger balance", async () => {
    const rows = await getStatementRows(userId, new Date(0), new Date(Date.now() + 60_000));
    const totals = statementTotals(rows);
    expect(totals.netSalaryAccountMinor).toBe((await getDashboard(userId)).balances.salaryMinor);

    const csv = statementCsv(rows).trim().split("\r\n");
    expect(csv).toHaveLength(5);
    expect(csv[0]).toMatch(/^Date,Reference,Type/);
    expect(csv[1]).toMatch(/,success,1000\.00,1000\.00$/); // ₦1,000 salary in, +₦1,000 on the salary account
  });
});
