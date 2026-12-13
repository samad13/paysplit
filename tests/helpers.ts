import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { setDb, type Db } from "@/server/db";
import { setMailTransport } from "@/server/email";
import * as schema from "@/server/db/schema";
import { setProviders } from "@/server/providers";
import { PaystackProvider } from "@/server/providers/paystack";
import { ProviderError, type PaymentProvider, type TransferState } from "@/server/providers/types";

const SECRET = "sk_test_unit_tests_only";

Object.assign(process.env, {
  DATABASE_URL: "postgres://unused",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
  PAYSTACK_SECRET_KEY: SECRET,
  DOJAH_APP_ID: "app",
  DOJAH_SECRET_KEY: "secret",
  CRON_SECRET: "a-long-enough-cron-secret",
  ALLOW_SIMULATED_PAYIN: "true",
  SMTP_HOST: "smtp.test.invalid",
  SMTP_PORT: "465",
  SMTP_USER: "emailapikey",
  SMTP_PASS: "smtp-password-for-tests",
  EMAIL_FROM: "PaySplit <paysplit@talentnation.ai>",
});

/**
 * Stand-in for the SMTP transport: records every message instead of sending
 * it, or fails like a mail server would. Installed for every test file, so no
 * test can reach a real mail server.
 */
export class FakeMailer {
  readonly sent: { from: string; to: string; subject: string; text: string; html: string; replyTo?: string }[] = [];
  failWith: Error | null = null;
  async sendMail(message: Record<string, unknown>) {
    if (this.failWith) throw this.failWith;
    this.sent.push(message as FakeMailer["sent"][number]);
    return { messageId: `<${this.sent.length}@test>` };
  }
}
export function installFakeMailer(): FakeMailer {
  const mailer = new FakeMailer();
  setMailTransport(mailer);
  return mailer;
}
installFakeMailer();

/** A real Postgres (in-process), with the real migrations applied. */
export async function createTestDb(): Promise<Db> {
  const database = drizzle(new PGlite(), { schema });
  await migrate(database, { migrationsFolder: "./drizzle" });
  const db = database as unknown as Db;
  setDb(db);
  return db;
}

/**
 * Stand-in for the payment provider. It keeps its own record of transfers by
 * reference, like the real one, so tests can assert what was actually paid.
 * Webhook signing and parsing are the real Paystack implementation.
 */
export class FakePaymentProvider implements PaymentProvider {
  readonly name = "paystack";
  private readonly real = new PaystackProvider(SECRET);
  /** What the next transfer call does. */
  mode: "success" | "pending" | "fail" | "reject" | "timeout_after_accepting" | "timeout_before_accepting" = "success";
  readonly onRecord = new Map<string, TransferState>();
  /** Every time money would really have left: one entry per accepted transfer. */
  readonly paid: { reference: string; amountMinor: number }[] = [];
  transferCalls = 0;

  async createCollectionAccount() {
    return { customerCode: "CUS_test", accountNumber: "9900000001", accountName: "PaySplit / Test User", bankName: "Test Bank" };
  }
  async listBanks() {
    return [{ name: "Test Bank", code: "001" }];
  }
  async resolveAccount() {
    return { accountName: "TEST ACCOUNT" };
  }
  async createRecipient() {
    return { recipientCode: "RCP_test" };
  }

  async transfer(input: { reference: string; amountMinor: number }): Promise<TransferState> {
    this.transferCalls += 1;
    if (this.onRecord.has(input.reference)) throw new ProviderError("Please provide a unique reference", "rejected", 400);
    if (this.mode === "reject") throw new ProviderError("Your balance is not enough to fulfil this request", "rejected", 400);
    if (this.mode === "timeout_before_accepting") throw new ProviderError("timeout", "unavailable");

    const state: TransferState =
      this.mode === "fail" ? { status: "failed", reason: "Bank declined" } : this.mode === "success" ? { status: "success" } : { status: "pending" };
    this.onRecord.set(input.reference, state);
    if (state.status !== "failed") this.paid.push({ reference: input.reference, amountMinor: input.amountMinor });
    if (this.mode === "timeout_after_accepting") throw new ProviderError("timeout", "unavailable");
    return state;
  }

  async getTransfer(reference: string) {
    return this.onRecord.get(reference) ?? ("not_found" as const);
  }
  /** The provider finishes a pending transfer. */
  complete(reference: string, status: "success" | "failed") {
    this.onRecord.set(reference, { status });
  }
  parseWebhook(rawBody: string, signature: string | null) {
    return this.real.parseWebhook(rawBody, signature);
  }
  signWebhook(rawBody: string) {
    return this.real.signWebhook(rawBody);
  }
}

export function useFakeProvider(): FakePaymentProvider {
  const provider = new FakePaymentProvider();
  setProviders({ payment: provider });
  return provider;
}

/** A verified user with an active salary account. */
export async function seedUser(db: Db, overrides: Partial<typeof schema.profiles.$inferInsert> = {}) {
  const id = randomUUID();
  const suffix = id.slice(0, 8);
  await db.insert(schema.profiles).values({
    id,
    email: `${suffix}@example.com`,
    firstName: "Ada",
    lastName: "Test",
    country: "NG",
    phone: "+2348000000000",
    kycStatus: "approved",
    notifyEmail: false,
    ...overrides,
  });
  await db.insert(schema.collectionAccounts).values({
    userId: id,
    provider: "paystack",
    status: "active",
    customerCode: `CUS_${suffix}`,
    accountNumber: `99${suffix}`,
    accountName: "PaySplit / Ada Test",
    bankName: "Test Bank",
  });
  return id;
}

export async function addWalletRule(db: Db, userId: string, rule: { name: string; method: "fixed" | "percentage"; value: number; priority: number; createdAt?: Date }) {
  const [wallet] = await db.insert(schema.wallets).values({ userId, name: rule.name, category: "Savings" }).returning();
  await db.insert(schema.splitRules).values({ userId, destinationType: "wallet", walletId: wallet.id, status: "active", ...rule });
  return wallet.id;
}

export async function addBeneficiaryRule(db: Db, userId: string, rule: { name: string; method: "fixed" | "percentage"; value: number; priority: number; createdAt?: Date }) {
  const [beneficiary] = await db
    .insert(schema.beneficiaries)
    .values({ userId, name: rule.name, category: "Family", bankCode: "001", bankName: "Test Bank", accountNumber: "0000000000", accountName: rule.name.toUpperCase() })
    .returning();
  await db.insert(schema.splitRules).values({ userId, destinationType: "beneficiary", beneficiaryId: beneficiary.id, status: "active", ...rule });
  return beneficiary.id;
}

/** A signed Paystack "dedicated account credited" event, as the webhook route receives it. */
export function payInEvent(provider: FakePaymentProvider, input: { accountNumber: string; amountMinor: number; reference: string }) {
  const rawBody = JSON.stringify({
    event: "charge.success",
    data: {
      id: input.reference,
      reference: input.reference,
      amount: input.amountMinor,
      currency: "NGN",
      channel: "dedicated_nuban",
      paid_at: "2026-12-01T09:00:00.000Z",
      customer: { customer_code: "unused" },
      authorization: { receiver_bank_account_number: input.accountNumber, sender_name: "Employer Ltd" },
    },
  });
  return { rawBody, signature: provider.signWebhook(rawBody) };
}

export function transferEvent(provider: FakePaymentProvider, reference: string, outcome: "success" | "failed" | "reversed") {
  const rawBody = JSON.stringify({ event: `transfer.${outcome}`, data: { id: `${reference}-${outcome}`, reference } });
  return { rawBody, signature: provider.signWebhook(rawBody) };
}
