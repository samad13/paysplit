import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/server/db";
import { collectionAccounts, notifications, splitExecutions, transactions } from "@/server/db/schema";
import { maskEmail, sendTestEmail } from "@/server/email";
import { senderAddress } from "@/server/env";
import { ledgerIntegrity, userBalances } from "@/server/ledger";
import { notify, sendWelcome } from "@/server/notify";
import { handlePaymentWebhook } from "@/server/payins";
import { runSplit } from "@/server/split/execute";
import {
  addBeneficiaryRule,
  addWalletRule,
  createTestDb,
  type FakeMailer,
  type FakePaymentProvider,
  payInEvent,
  seedUser,
  transferEvent,
  installFakeMailer,
  useFakeProvider,
} from "./helpers";

const NAIRA = 100;
let db: Db;
let provider: FakePaymentProvider;
let mailer: FakeMailer;

beforeAll(async () => {
  db = await createTestDb();
});
beforeEach(() => {
  provider = useFakeProvider();
  mailer = installFakeMailer();
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function salaryEvent(userId: string, amountMinor: number, reference = `ref_${Math.random().toString(36).slice(2)}`) {
  const [account] = await db.select().from(collectionAccounts).where(eq(collectionAccounts.userId, userId));
  return payInEvent(provider, { accountNumber: account.accountNumber!, amountMinor, reference });
}
const emailsTo = (address: string) => mailer.sent.filter((m) => m.to === address);
const emailOf = async (userId: string) => `${userId.slice(0, 8)}@example.com`; // seedUser's address

describe("email notifications go through the SMTP transport", () => {
  it("sends from EMAIL_FROM to the user, with the notification's subject, text and link", async () => {
    const userId = await seedUser(db, { notifyEmail: true });
    await sendWelcome(userId);

    const [mail] = emailsTo(await emailOf(userId));
    expect(mail).toMatchObject({ from: "PaySplit <paysplit@talentnation.ai>", subject: "Welcome to PaySplit" });
    expect(mail.text).toContain("Your email is verified");
    expect(mail.text).toContain("/verification");
    expect(mail.html).toContain("Hi Ada,");
  });

  it("reaches every user, not only one address", async () => {
    const users = await Promise.all([1, 2, 3].map(() => seedUser(db, { notifyEmail: true })));
    for (const userId of users) await sendWelcome(userId);
    for (const userId of users) expect(emailsTo(await emailOf(userId))).toHaveLength(1);
  });

  it("respects the email preference, except for mandatory notices", async () => {
    const userId = await seedUser(db, { notifyEmail: false });
    await notify({ userId, type: "salary_received", title: "Salary", body: "b", dedupeKey: `pref:${userId}:1` });
    expect(emailsTo(await emailOf(userId))).toHaveLength(0);
    await notify({ userId, type: "transfer_failed", title: "Failed", body: "b", dedupeKey: `pref:${userId}:2`, mandatory: true });
    expect(emailsTo(await emailOf(userId))).toHaveLength(1);
  });

  it("sends the salary, split and receipt emails for a pay-in", async () => {
    const userId = await seedUser(db, { notifyEmail: true });
    await addBeneficiaryRule(db, userId, { name: "Mum", method: "fixed", value: 100 * NAIRA, priority: 1 });
    const event = await salaryEvent(userId, 1000 * NAIRA);
    const { payInId } = await handlePaymentWebhook(event.rawBody, event.signature);
    await runSplit({ payInId: payInId!, trigger: "auto" });

    const subjects = emailsTo(await emailOf(userId)).map((m) => m.subject);
    expect(subjects).toEqual(expect.arrayContaining(["Salary received: ₦1,000.00", "Receipt: ₦100.00 sent to Mum", "Split completed"]));
  });
});

describe("duplicate events", () => {
  it("a redelivered salary webhook sends one email", async () => {
    const userId = await seedUser(db, { notifyEmail: true });
    const event = await salaryEvent(userId, 500 * NAIRA);
    await handlePaymentWebhook(event.rawBody, event.signature);
    await handlePaymentWebhook(event.rawBody, event.signature);
    expect(emailsTo(await emailOf(userId)).filter((m) => m.subject.startsWith("Salary received"))).toHaveLength(1);
  });

  it("a redelivered transfer webhook sends one receipt", async () => {
    const userId = await seedUser(db, { notifyEmail: true });
    await addBeneficiaryRule(db, userId, { name: "Mum", method: "fixed", value: 100 * NAIRA, priority: 1 });
    provider.mode = "pending";
    const event = await salaryEvent(userId, 1000 * NAIRA);
    const { payInId } = await handlePaymentWebhook(event.rawBody, event.signature);
    await runSplit({ payInId: payInId!, trigger: "auto" });
    const [txn] = await db.select().from(transactions).where(sql`${transactions.userId} = ${userId} and ${transactions.type} = 'beneficiary_transfer'`);

    const settled = transferEvent(provider, txn.providerReference!, "success");
    await handlePaymentWebhook(settled.rawBody, settled.signature);
    await handlePaymentWebhook(settled.rawBody, settled.signature);
    expect(emailsTo(await emailOf(userId)).filter((m) => m.subject.startsWith("Receipt:"))).toHaveLength(1);
  });
});

describe("a failing mail server", () => {
  it("does not break the webhook, the split or the transfers, and the in-app notifications are kept", async () => {
    mailer.failWith = Object.assign(new Error("Invalid login: 535 Authentication Failed"), { code: "EAUTH" });
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const userId = await seedUser(db, { notifyEmail: true });
    await addWalletRule(db, userId, { name: "Savings", method: "percentage", value: 1_000, priority: 1 });
    await addBeneficiaryRule(db, userId, { name: "Mum", method: "fixed", value: 200 * NAIRA, priority: 2 });

    const event = await salaryEvent(userId, 1000 * NAIRA);
    const { payInId } = await handlePaymentWebhook(event.rawBody, event.signature);
    const result = await runSplit({ payInId: payInId!, trigger: "auto" });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [execution] = await db.select().from(splitExecutions).where(eq(splitExecutions.id, result.executionId));
    expect(execution.status).toBe("successful");
    expect(await userBalances(db, userId)).toMatchObject({ salaryMinor: 700 * NAIRA, inFlightMinor: 0 });
    expect((await ledgerIntegrity(db)).ok).toBe(true);
    const inApp = await db.select().from(notifications).where(and(eq(notifications.userId, userId)));
    expect(inApp.map((n) => n.type)).toEqual(expect.arrayContaining(["salary_received", "transfer_success", "split_completed"]));

    // Logged clearly: masked recipient and the server's error; no password, address or body.
    const logged = errors.mock.calls.map((c) => String(c[0])).filter((line) => line.includes('"email.failed"'));
    expect(logged.length).toBeGreaterThan(0);
    const address = await emailOf(userId);
    for (const line of logged) {
      expect(line).toContain(maskEmail(address));
      expect(line).toContain("535 Authentication Failed");
      expect(line).not.toContain(address);
      expect(line).not.toContain("smtp-password-for-tests");
      expect(line).not.toContain("arrived in your salary account");
    }
  });

  it("gives the admin test email the server's exact error", async () => {
    mailer.failWith = Object.assign(new Error("Invalid login: 535 Authentication Failed"), { code: "EAUTH" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendTestEmail("someone@example.com", "admin@example.com")).toEqual({
      ok: false,
      skipped: false,
      error: "Invalid login: 535 Authentication Failed (EAUTH)",
    });
    mailer.failWith = null;
    expect(await sendTestEmail("someone@example.com", "admin@example.com")).toEqual({ ok: true });
    expect(mailer.sent.at(-1)).toMatchObject({ to: "someone@example.com", subject: "PaySplit test email" });
  });
});

describe("email settings", () => {
  it("reads the sender address with or without a display name", () => {
    expect(senderAddress("PaySplit <PaySplit@TalentNation.ai>")).toBe("paysplit@talentnation.ai");
    expect(senderAddress("paysplit@talentnation.ai")).toBe("paysplit@talentnation.ai");
  });

  it("skips and logs, without failing, when SMTP is not configured", async () => {
    vi.resetModules();
    const saved = process.env.SMTP_PASS;
    delete process.env.SMTP_PASS;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const fresh = await import("@/server/email");
      expect(await fresh.sendMail({ to: "a@example.com", subject: "s", html: "h", text: "t" }, "test")).toEqual({
        ok: false,
        skipped: true,
        reason: "SMTP_PASS not set",
      });
      expect(warn.mock.calls.some((c) => String(c[0]).includes('"email.skipped"'))).toBe(true);
    } finally {
      process.env.SMTP_PASS = saved;
      vi.resetModules();
    }
  });

  it("warns at startup when EMAIL_FROM is not on @talentnation.ai", async () => {
    vi.resetModules();
    const saved = process.env.EMAIL_FROM;
    process.env.EMAIL_FROM = "PaySplit <onboarding@resend.dev>";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const fresh = await import("@/server/env");
      fresh.env();
      expect(warn.mock.calls.some((c) => String(c[0]).includes("email.sender_not_verified"))).toBe(true);
    } finally {
      process.env.EMAIL_FROM = saved;
      vi.resetModules();
    }
  });
});
