import { randomUUID } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ADMIN_SENDER, payInEligibility, runAdminPayIn } from "@/server/admin";
import type { Db } from "@/server/db";
import { adminPayInRuns, auditLogs, collectionAccounts, payIns, profiles, splitExecutions, webhookEvents } from "@/server/db/schema";
import { userBalances } from "@/server/ledger";
import { addWalletRule, createTestDb, seedUser, useFakeProvider } from "./helpers";

const NAIRA = 100;
let db: Db;

beforeAll(async () => {
  db = await createTestDb();
});
beforeEach(() => {
  useFakeProvider();
});

async function seedAdmin() {
  const id = randomUUID();
  await db.insert(profiles).values({ id, email: `admin-${id.slice(0, 8)}@example.com`, firstName: "Ada", lastName: "Admin", role: "admin" });
  return id;
}

async function runsFor(userId: string) {
  return db.select().from(adminPayInRuns).where(eq(adminPayInRuns.userId, userId));
}

describe("admin pay-in eligibility", () => {
  it("allows only verified customers with an active salary account, and says why not", () => {
    const verified = { role: "customer" as const, kycStatus: "approved" as const };
    expect(payInEligibility(verified, { status: "active" })).toEqual({ eligible: true });
    expect(payInEligibility({ ...verified, kycStatus: "pending_review" }, { status: "active" })).toEqual({ eligible: false, reason: "Identity not verified" });
    expect(payInEligibility(verified, null)).toEqual({ eligible: false, reason: "No salary account yet" });
    expect(payInEligibility(verified, { status: "pending" })).toEqual({ eligible: false, reason: "Salary account still being set up" });
    expect(payInEligibility(verified, { status: "failed" })).toEqual({ eligible: false, reason: "Salary account setup failed" });
    expect(payInEligibility({ ...verified, role: "admin" }, { status: "active" })).toMatchObject({ eligible: false });
  });
});

describe("admin pay-in run", () => {
  it("sends the pay-in through the signed webhook path, splits it, and records who did what", async () => {
    const adminId = await seedAdmin();
    const userId = await seedUser(db);
    const walletId = await addWalletRule(db, userId, { name: "Savings", method: "percentage", value: 2_000, priority: 1 });

    const { runId } = await runAdminPayIn({ adminId, userId, amountMinor: 500_000 * NAIRA });

    const [run] = await db.select().from(adminPayInRuns).where(eq(adminPayInRuns.id, runId));
    expect(run).toMatchObject({ adminId, userId, amountMinor: 500_000 * NAIRA, result: "split", message: null });
    expect(run.createdAt).toBeInstanceOf(Date);

    // The pay-in carries the run's provider reference and came in as a provider event.
    const [payIn] = await db.select().from(payIns).where(eq(payIns.id, run.payInId!));
    expect(payIn).toMatchObject({ userId, providerReference: run.providerReference, senderName: ADMIN_SENDER, amountMinor: 500_000 * NAIRA });
    expect(await db.select().from(webhookEvents).where(like(webhookEvents.eventKey, `%${run.providerReference}%`))).toHaveLength(1);

    // The split ran once, on the original amount.
    const [execution] = await db.select().from(splitExecutions).where(eq(splitExecutions.payInId, payIn.id));
    expect(execution.id).toBe(run.executionId);
    const balances = await userBalances(db, userId);
    expect(balances.wallets[walletId]).toBe(100_000 * NAIRA);
    expect(balances.salaryMinor).toBe(400_000 * NAIRA);

    const [entry] = await db.select().from(auditLogs).where(eq(auditLogs.entityId, runId));
    expect(entry).toMatchObject({ userId: adminId, action: "admin.payin_run" });
    expect(entry.metadata).toMatchObject({ targetUserId: userId, amountMinor: 500_000 * NAIRA, result: "split", providerReference: run.providerReference });
  });

  it("records the run without a split when the user has no active rules", async () => {
    const adminId = await seedAdmin();
    const userId = await seedUser(db);

    const { runId } = await runAdminPayIn({ adminId, userId, amountMinor: 300_000 * NAIRA });

    const [run] = await db.select().from(adminPayInRuns).where(eq(adminPayInRuns.id, runId));
    expect(run).toMatchObject({ result: "no_split", executionId: null });
    expect(run.payInId).not.toBeNull();
    expect(run.message).toMatch(/no active split rules/);
    expect((await userBalances(db, userId)).salaryMinor).toBe(300_000 * NAIRA);
  });

  it("refuses ineligible users and moves no money", async () => {
    const adminId = await seedAdmin();
    const unverified = await seedUser(db, { kycStatus: "pending_review" });
    const noAccount = await seedUser(db);
    await db.update(collectionAccounts).set({ status: "pending" }).where(eq(collectionAccounts.userId, noAccount));

    await expect(runAdminPayIn({ adminId, userId: unverified, amountMinor: 1000 })).rejects.toThrow(/identity not verified/);
    await expect(runAdminPayIn({ adminId, userId: noAccount, amountMinor: 1000 })).rejects.toThrow(/still being set up/);
    await expect(runAdminPayIn({ adminId, userId: adminId, amountMinor: 1000 })).rejects.toThrow(/User not found/);
    for (const userId of [unverified, noAccount]) {
      expect(await db.select().from(payIns).where(eq(payIns.userId, userId))).toHaveLength(0);
      expect(await runsFor(userId)).toHaveLength(0);
    }
  });

  it("refuses a caller who is not an admin, even if the action guard were skipped", async () => {
    const customerId = await seedUser(db);
    const userId = await seedUser(db);
    await expect(runAdminPayIn({ adminId: customerId, userId, amountMinor: 1000 })).rejects.toThrow(/Only admins/);
    expect(await db.select().from(payIns).where(eq(payIns.userId, userId))).toHaveLength(0);
    expect(await runsFor(userId)).toHaveLength(0);
  });

  it("rejects amounts that are not a positive number of kobo", async () => {
    const adminId = await seedAdmin();
    const userId = await seedUser(db);
    for (const amountMinor of [0, -100, 1.5, Number.NaN]) {
      await expect(runAdminPayIn({ adminId, userId, amountMinor })).rejects.toThrow(/salary amount/);
    }
    expect(await runsFor(userId)).toHaveLength(0);
  });

  it("gives every run its own pay-in, so two runs for the same user are two salaries split once each", async () => {
    const adminId = await seedAdmin();
    const userId = await seedUser(db);
    await addWalletRule(db, userId, { name: "Rent", method: "fixed", value: 100_000 * NAIRA, priority: 1 });

    await runAdminPayIn({ adminId, userId, amountMinor: 200_000 * NAIRA });
    await runAdminPayIn({ adminId, userId, amountMinor: 200_000 * NAIRA });

    const runs = await runsFor(userId);
    expect(runs).toHaveLength(2);
    expect(new Set(runs.map((r) => r.providerReference)).size).toBe(2);
    expect(new Set(runs.map((r) => r.executionId)).size).toBe(2);
    expect((await userBalances(db, userId)).salaryMinor).toBe(200_000 * NAIRA);
  });
});
