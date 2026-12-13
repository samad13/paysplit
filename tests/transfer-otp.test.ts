import { eq, sql } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "@/server/db";
import { collectionAccounts, transactions } from "@/server/db/schema";
import { userBalances } from "@/server/ledger";
import { handlePaymentWebhook } from "@/server/payins";
import { PaystackProvider } from "@/server/providers/paystack";
import { runSplit } from "@/server/split/execute";
import { applyTransferState } from "@/server/transfers";
import { addBeneficiaryRule, createTestDb, payInEvent, seedUser, useFakeProvider } from "./helpers";

const NAIRA = 100;
let db: Db;
beforeAll(async () => {
  db = await createTestDb();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** Paystack answers every request with this transfer status. */
function paystackAnswers(status: string) {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ status: true, message: "ok", data: { status, transfer_code: "TRF_x" } })));
}

describe("a transfer Paystack holds at status 'otp'", () => {
  it("is read as pending, never as success, from both the transfer call and a requery", async () => {
    const paystack = new PaystackProvider("sk_test_unit");
    paystackAnswers("otp");
    const sent = await paystack.transfer({ reference: "r1", amountMinor: 100, recipientCode: "RCP_x", reason: "test" });
    const requeried = await paystack.getTransfer("r1");
    for (const state of [sent, requeried]) {
      expect(state).toEqual({ status: "pending", reason: expect.stringContaining("OTP") });
    }
  });

  it("keeps the money on hold and the transfer pending in PaySplit, then settles on Paystack's final answer", async () => {
    const provider = useFakeProvider();
    const userId = await seedUser(db);
    await addBeneficiaryRule(db, userId, { name: "Mother", method: "fixed", value: 400 * NAIRA, priority: 1 });
    const [account] = await db.select().from(collectionAccounts).where(eq(collectionAccounts.userId, userId));
    provider.mode = "pending";
    const event = payInEvent(provider, { accountNumber: account.accountNumber!, amountMinor: 1000 * NAIRA, reference: `ref_${userId}` });
    const { payInId } = await handlePaymentWebhook(event.rawBody, event.signature);
    await runSplit({ payInId: payInId!, trigger: "auto" });
    const transferOf = async () => (await db.select().from(transactions).where(sql`${transactions.userId} = ${userId} and ${transactions.type} = 'beneficiary_transfer'`))[0];
    const reference = (await transferOf()).providerReference!;

    // Paystack says "otp" (what the provider maps it to).
    paystackAnswers("otp");
    const onRecord = await new PaystackProvider("sk_test_unit").getTransfer(reference);
    if (onRecord === "not_found") throw new Error("expected a record");
    await applyTransferState(reference, onRecord);
    expect(await transferOf()).toMatchObject({ status: "pending", failureReason: expect.stringContaining("OTP") });
    expect(await userBalances(db, userId)).toMatchObject({ salaryMinor: 600 * NAIRA, inFlightMinor: 400 * NAIRA });

    // Once confirmed and paid, the same transfer settles as a success.
    await applyTransferState(reference, { status: "success" });
    expect(await transferOf()).toMatchObject({ status: "success", failureReason: null });
    expect(await userBalances(db, userId)).toMatchObject({ salaryMinor: 600 * NAIRA, inFlightMinor: 0 });
  });
});
