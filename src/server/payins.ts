import { and, eq, or } from "drizzle-orm";
import { CURRENCY, formatMoney } from "@/lib/money";
import { db } from "./db";
import { collectionAccounts, payIns, transactions, webhookEvents } from "./db/schema";
import { env } from "./env";
import { accountFor, lockUser, move } from "./ledger";
import { notify } from "./notify";
import { paymentProvider, type PaymentWebhookEvent } from "./providers";
import { audit, log, newReference, UserError } from "./support";
import { applyTransferState } from "./transfers";

type PayInEvent = Extract<PaymentWebhookEvent, { kind: "pay_in" }>;

/**
 * Record a confirmed credit to a user's collection account.
 * Idempotent on the provider's reference: a repeated notification returns the
 * existing pay-in and records nothing new.
 */
export async function recordPayIn(provider: string, event: PayInEvent): Promise<{ payInId: string; created: boolean } | null> {
  if (event.currency !== CURRENCY) {
    log("warn", "payin.unsupported_currency", { reference: event.reference });
    return null;
  }
  const matchers = [
    event.customerCode ? eq(collectionAccounts.customerCode, event.customerCode) : undefined,
    event.accountNumber ? eq(collectionAccounts.accountNumber, event.accountNumber) : undefined,
  ].filter((m) => m !== undefined);
  if (matchers.length === 0) return null;
  const [account] = await db()
    .select()
    .from(collectionAccounts)
    .where(and(eq(collectionAccounts.provider, provider), eq(collectionAccounts.status, "active"), or(...matchers)));
  if (!account) {
    log("warn", "payin.unknown_account", { reference: event.reference });
    return null;
  }
  const userId = account.userId;

  const result = await db().transaction(async (tx) => {
    await lockUser(tx, userId);
    const [payIn] = await tx
      .insert(payIns)
      .values({
        userId,
        provider,
        providerReference: event.reference,
        amountMinor: event.amountMinor,
        currency: event.currency,
        senderName: event.senderName,
        receivedAt: event.paidAt,
      })
      .onConflictDoNothing({ target: [payIns.provider, payIns.providerReference] })
      .returning({ id: payIns.id });

    if (!payIn) {
      const [existing] = await tx
        .select({ id: payIns.id })
        .from(payIns)
        .where(and(eq(payIns.provider, provider), eq(payIns.providerReference, event.reference)));
      return { payInId: existing.id, created: false, transactionId: null };
    }

    const [txn] = await tx
      .insert(transactions)
      .values({
        userId,
        reference: newReference("ps"),
        type: "salary_in",
        status: "success",
        amountMinor: event.amountMinor,
        currency: event.currency,
        description: "Salary received",
        sourceLabel: event.senderName || "Bank transfer",
        destinationLabel: "Salary account",
        providerReference: event.reference,
        settledAt: new Date(),
      })
      .returning({ id: transactions.id });

    await move(tx, {
      transactionId: txn.id,
      memo: "Salary pay-in confirmed by provider",
      from: await accountFor(tx, { kind: "provider_float" }),
      to: await accountFor(tx, { kind: "salary", userId }),
      amountMinor: event.amountMinor,
    });
    await audit(tx, { userId, action: "payin.recorded", entityId: payIn.id, metadata: { amountMinor: event.amountMinor } });
    return { payInId: payIn.id, created: true, transactionId: txn.id };
  });

  if (result.created) {
    await notify({
      userId,
      type: "salary_received",
      title: `Salary received: ${formatMoney(event.amountMinor)}`,
      body: `${formatMoney(event.amountMinor)} arrived in your salary account. Your active split rules will run on it automatically.`,
      link: `/transactions/${result.transactionId}`,
      dedupeKey: `payin:${result.payInId}`,
    });
  }
  return { payInId: result.payInId, created: result.created };
}

/**
 * Single entry point for payment-provider webhooks.
 *
 * The event log is an audit trail, not the idempotency mechanism: a redelivered
 * event is processed again on purpose, because the first attempt may have died
 * half way. Each handler below is idempotent on its own.
 */
export async function handlePaymentWebhook(rawBody: string, signature: string | null): Promise<{ payInId: string | null }> {
  const provider = paymentProvider();
  const event = provider.parseWebhook(rawBody, signature); // throws on a bad signature

  await db()
    .insert(webhookEvents)
    .values({ provider: provider.name, eventKey: event.key, eventType: event.type })
    .onConflictDoNothing();

  if (event.kind === "pay_in") {
    const recorded = await recordPayIn(provider.name, event);
    return { payInId: recorded?.payInId ?? null };
  }
  if (event.kind === "transfer") {
    await applyTransferState(event.reference, event.state);
  }
  return { payInId: null };
}

/**
 * Sandbox helper, used only by the admin console's test pay-in. Builds the
 * event Paystack sends when a dedicated account is credited, signs it with
 * the real secret, and feeds it through the SAME webhook handler, so signature
 * checking, idempotency and the split all run exactly as they do for a
 * provider-sent event.
 */
export async function simulatePayIn(
  userId: string,
  amountMinor: number,
  options: { reference?: string; senderName?: string } = {},
): Promise<{ payInId: string | null; reference: string }> {
  if (env().ALLOW_SIMULATED_PAYIN !== "true") throw new UserError("Simulated pay-ins are disabled. Set ALLOW_SIMULATED_PAYIN=true.");
  const [account] = await db().select().from(collectionAccounts).where(eq(collectionAccounts.userId, userId));
  if (!account || account.status !== "active") throw new UserError("This user has no active salary account.");

  const reference = options.reference ?? `sim_${newReference("ps")}`;
  const rawBody = JSON.stringify({
    event: "charge.success",
    data: {
      id: reference,
      reference,
      amount: amountMinor,
      currency: CURRENCY,
      channel: "dedicated_nuban",
      status: "success",
      paid_at: new Date().toISOString(),
      customer: { customer_code: account.customerCode },
      authorization: { receiver_bank_account_number: account.accountNumber, sender_name: options.senderName ?? "Simulated Employer Ltd" },
    },
  });
  const { payInId } = await handlePaymentWebhook(rawBody, paymentProvider().signWebhook(rawBody));
  return { payInId, reference };
}
