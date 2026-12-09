import { and, eq, inArray, lt } from "drizzle-orm";
import { formatMoney } from "@/lib/money";
import { db } from "./db";
import { beneficiaries, profiles, transactions } from "./db/schema";
import { accountFor, balanceOf, lockUser, move } from "./ledger";
import { notify } from "./notify";
import { paymentProvider, ProviderError, type TransferState } from "./providers";
import { refreshExecutionStatus } from "./split/status";
import { audit, log, UserError } from "./support";

/**
 * Payouts to beneficiaries.
 *
 * Life of a transfer:
 *  1. HOLD     (in a DB transaction) salary -> transfer_clearing, status pending.
 *  2. DISPATCH (outside any DB transaction) ask the provider to pay, quoting
 *              our reference, which the provider treats as an idempotency key.
 *  3. SETTLE   on the provider's answer, webhook or reconciliation:
 *                success: clearing -> provider float (the money has left)
 *                failed:  clearing -> salary        (the hold is released)
 *
 * Guarantees:
 *  - Settlement is a compare-and-set on status, so duplicate or out-of-order
 *    provider events settle a transfer at most once and never regress it.
 *  - An unknown outcome (timeout, 5xx) is never treated as a failure. The
 *    transfer stays pending until the provider's record says what happened.
 *  - A retry is a new attempt with a new reference, and is only possible once
 *    the previous attempt is CONFIRMED failed. So a beneficiary cannot be
 *    paid twice for one instruction.
 */

const OPEN = ["pending", "retrying"] as const;

export async function dispatchTransfer(transactionId: string): Promise<void> {
  const [txn] = await db().select().from(transactions).where(eq(transactions.id, transactionId));
  if (!txn || txn.type !== "beneficiary_transfer" || !txn.beneficiaryId || !txn.providerReference) return;
  if (!OPEN.includes(txn.status as (typeof OPEN)[number])) return;

  const provider = paymentProvider();
  const reference = txn.providerReference;
  try {
    const [beneficiary] = await db().select().from(beneficiaries).where(eq(beneficiaries.id, txn.beneficiaryId));
    let recipientCode = beneficiary.recipientCode;
    if (!recipientCode) {
      ({ recipientCode } = await provider.createRecipient({
        name: beneficiary.accountName,
        bankCode: beneficiary.bankCode,
        accountNumber: beneficiary.accountNumber,
      }));
      await db().update(beneficiaries).set({ recipientCode }).where(eq(beneficiaries.id, beneficiary.id));
    }

    await db().update(transactions).set({ dispatchedAt: new Date(), updatedAt: new Date() }).where(eq(transactions.id, txn.id));
    const state = await provider.transfer({
      reference,
      amountMinor: txn.amountMinor,
      recipientCode,
      reason: beneficiary.narration || txn.description,
    });
    await applyTransferState(reference, state);
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error;
    log("warn", "transfer.dispatch_error", { transactionId, kind: error.kind, status: error.httpStatus });

    // Do not guess what happened: ask the provider what it has on record.
    let onRecord: TransferState | "not_found";
    try {
      onRecord = await provider.getTransfer(reference);
    } catch {
      return; // still unknown; stays pending for the reconciliation job
    }
    if (onRecord !== "not_found") await applyTransferState(reference, onRecord);
    else if (error.kind === "rejected") await applyTransferState(reference, { status: "failed", reason: error.message });
    // unavailable + not on record: stays pending; reconciliation re-sends the SAME reference.
  }
}

/** Apply a provider-reported state, from an API response, a webhook or reconciliation. */
export async function applyTransferState(providerReference: string, state: TransferState): Promise<void> {
  if (state.status === "pending") {
    if (state.reason) {
      await db()
        .update(transactions)
        .set({ failureReason: state.reason })
        .where(and(eq(transactions.providerReference, providerReference), inArray(transactions.status, [...OPEN])));
    }
    return;
  }

  const settled = await db().transaction(async (tx) => {
    const [txn] = await tx.select().from(transactions).where(eq(transactions.providerReference, providerReference));
    if (!txn || txn.type !== "beneficiary_transfer") return null;
    await lockUser(tx, txn.userId);

    // Compare-and-set: open -> success/failed, or success -> reversed. Anything else is a no-op.
    const from = state.status === "reversed" ? (["success"] as const) : OPEN;
    const [updated] = await tx
      .update(transactions)
      .set({
        status: state.status,
        failureReason: state.status === "success" ? null : (state.reason ?? "The transfer did not go through."),
        settledAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(transactions.id, txn.id), inArray(transactions.status, [...from])))
      .returning();
    if (!updated) return null;

    const [salary, clearing, float] = await Promise.all([
      accountFor(tx, { kind: "salary", userId: txn.userId }),
      accountFor(tx, { kind: "transfer_clearing", userId: txn.userId }),
      accountFor(tx, { kind: "provider_float" }),
    ]);
    const amountMinor = txn.amountMinor;
    if (state.status === "success") {
      await move(tx, { transactionId: txn.id, memo: "Payout settled", from: clearing, to: float, amountMinor });
    } else if (state.status === "failed") {
      await move(tx, { transactionId: txn.id, memo: "Payout failed: hold released", from: clearing, to: salary, amountMinor });
    } else {
      await move(tx, { transactionId: txn.id, memo: "Payout reversed by provider", from: float, to: salary, amountMinor });
    }
    await audit(tx, { userId: txn.userId, action: `transfer.${state.status}`, entityId: txn.id, metadata: { attempt: txn.attempt } });
    return updated;
  });
  if (!settled) return;

  const amount = formatMoney(settled.amountMinor);
  const link = `/transactions/${settled.id}`;
  if (settled.status === "success") {
    await notify({
      userId: settled.userId,
      type: "transfer_success",
      title: `Receipt: ${amount} sent to ${settled.destinationLabel}`,
      body: `${amount} was sent to ${settled.destinationLabel}. Reference ${settled.reference}.`,
      link,
      dedupeKey: `transfer:${settled.id}:${settled.attempt}:success`,
    });
  } else {
    await notify({
      userId: settled.userId,
      type: "transfer_failed",
      title: `Transfer to ${settled.destinationLabel} ${settled.status === "reversed" ? "was reversed" : "failed"}`,
      body: `${amount} to ${settled.destinationLabel} did not go through and is back in your salary account. You can retry it from the transaction page.`,
      link,
      dedupeKey: `transfer:${settled.id}:${settled.attempt}:${settled.status}`,
      mandatory: true,
    });
  }
  if (settled.executionId) await refreshExecutionStatus(settled.executionId);
}

/** User-initiated retry of a transfer that is confirmed failed. */
export async function retryTransfer(userId: string, transactionId: string): Promise<void> {
  const executionId = await db().transaction(async (tx) => {
    await lockUser(tx, userId);
    const [txn] = await tx
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, transactionId), eq(transactions.userId, userId), eq(transactions.type, "beneficiary_transfer")));
    if (!txn || !txn.beneficiaryId) throw new UserError("Transfer not found.");
    if (txn.status !== "failed") throw new UserError("Only a failed transfer can be retried.");

    const [profile] = await tx.select().from(profiles).where(eq(profiles.id, userId));
    if (profile.kycStatus !== "approved") throw new UserError("Complete identity verification before sending money.");
    const [beneficiary] = await tx.select().from(beneficiaries).where(eq(beneficiaries.id, txn.beneficiaryId));
    if (beneficiary.archivedAt) throw new UserError("This beneficiary has been removed.");

    const salary = await accountFor(tx, { kind: "salary", userId });
    if ((await balanceOf(tx, salary)) < txn.amountMinor) {
      throw new UserError("Your salary account balance is too low to retry this transfer.");
    }

    const attempt = txn.attempt + 1;
    await tx
      .update(transactions)
      .set({
        status: "retrying",
        attempt,
        providerReference: `${txn.reference}_a${attempt}`,
        failureReason: null,
        dispatchedAt: null,
        settledAt: null,
        updatedAt: new Date(),
      })
      .where(eq(transactions.id, txn.id));
    const clearing = await accountFor(tx, { kind: "transfer_clearing", userId });
    await move(tx, { transactionId: txn.id, memo: `Payout retry ${attempt}: funds held`, from: salary, to: clearing, amountMinor: txn.amountMinor });
    await audit(tx, { userId, action: "transfer.retry", entityId: txn.id, metadata: { attempt } });
    return txn.executionId;
  });

  if (executionId) await refreshExecutionStatus(executionId);
  await dispatchTransfer(transactionId);
}

/**
 * Reconciliation: for every open transfer, take the provider's record as the
 * truth. Run by the scheduler; safe to run at any time and concurrently.
 */
export async function reconcileOpenTransfers(): Promise<{ checked: number }> {
  const quietSince = new Date(Date.now() - 60_000);
  const open = await db()
    .select()
    .from(transactions)
    .where(and(eq(transactions.type, "beneficiary_transfer"), inArray(transactions.status, [...OPEN]), lt(transactions.updatedAt, quietSince)))
    .limit(50);

  for (const txn of open) {
    if (!txn.providerReference) continue;
    try {
      const onRecord = await paymentProvider().getTransfer(txn.providerReference);
      if (onRecord === "not_found") {
        // The provider never received it (e.g. we crashed after the hold). Sending
        // the same reference again cannot double-pay.
        await dispatchTransfer(txn.id);
      } else {
        await applyTransferState(txn.providerReference, onRecord);
      }
    } catch (error) {
      log("warn", "transfer.reconcile_error", { transactionId: txn.id, error: String(error) });
    }
  }
  return { checked: open.length };
}
