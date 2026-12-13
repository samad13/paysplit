import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../src/server/db";
import { transactions } from "../src/server/db/schema";
import { reconcileOpenTransfers } from "../src/server/transfers";

/**
 * One-off: turn off Paystack's transfer OTP so automated payouts are not held
 * at status "otp", then settle any transfer that is already stuck there.
 *
 *   npm run paystack:disable-otp
 *
 * 1. POST /transfer/disable_otp: Paystack sends a confirmation code to the
 *    business's phone or email.
 * 2. You type that code here.
 * 3. POST /transfer/disable_otp_finalize with it.
 * 4. Open PaySplit transfers are checked against Paystack. Disabling OTP does
 *    not release a transfer that is already at "otp": Paystack waits for its
 *    own code. For each one you can confirm it (Paystack sends a fresh code)
 *    and it then completes under its ORIGINAL reference, so it cannot pay
 *    twice. It is never marked failed here: Paystack could still pay it, and
 *    a failed mark would release the money for a second payment.
 * 5. PaySplit's reconciliation applies Paystack's answer (success, failure or
 *    still pending), exactly as the scheduled job would.
 *
 * Reads PAYSTACK_SECRET_KEY and DATABASE_URL from .env.local. Prints neither.
 */
const BASE_URL = "https://api.paystack.co";
const key = process.env.PAYSTACK_SECRET_KEY ?? "";

type Envelope<T> = { status: boolean; message: string; data?: T };

async function paystack<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<Envelope<T>> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const json = (await res.json().catch(() => ({ status: false, message: `HTTP ${res.status}` }))) as Envelope<T>;
  return json;
}

function fail(message: string): never {
  console.error(`paystack:disable-otp: ${message}`);
  process.exit(1);
}

const rl = createInterface({ input, output });
const ask = async (question: string) => (await rl.question(question)).trim();
const askCode = async (question: string) => {
  const code = (await ask(question)).replace(/\s+/g, "");
  if (!/^\d{4,8}$/.test(code)) fail("That doesn't look like a Paystack code (4 to 8 digits). Nothing else was changed; run the script again.");
  return code;
};

async function disableOtp() {
  const sent = await paystack("POST", "/transfer/disable_otp");
  if (!sent.status) {
    // Already off: Paystack says so rather than sending a code.
    if (/already|not enabled|disabled/i.test(sent.message)) {
      console.log(`Transfer OTP is already disabled (${sent.message}).`);
      return;
    }
    fail(`Paystack refused: ${sent.message}`);
  }
  console.log(`\n${sent.message}`);
  const otp = await askCode("Enter the confirmation code Paystack sent you: ");
  const done = await paystack("POST", "/transfer/disable_otp_finalize", { otp });
  if (!done.status) fail(`Paystack did not accept the code: ${done.message}`);
  console.log(`Done: ${done.message}`);
}

/** Step 4: confirm transfers that Paystack is still holding at "otp". */
async function releaseStuckTransfers() {
  const open = await db()
    .select({ id: transactions.id, amountMinor: transactions.amountMinor, destination: transactions.destinationLabel, reference: transactions.providerReference })
    .from(transactions)
    .where(and(eq(transactions.type, "beneficiary_transfer"), inArray(transactions.status, ["pending", "retrying"])));

  console.log(`\nOpen PaySplit transfers: ${open.length}`);
  for (const txn of open) {
    if (!txn.reference) continue;
    const label = `₦${(txn.amountMinor / 100).toLocaleString("en-NG")} to ${txn.destination} (${txn.reference})`;
    const onRecord = await paystack<{ status: string; transfer_code: string }>("GET", `/transfer/verify/${encodeURIComponent(txn.reference)}`);
    if (!onRecord.status || !onRecord.data) {
      console.log(`- ${label}: Paystack says "${onRecord.message}". Reconciliation will handle it.`);
      continue;
    }
    if (onRecord.data.status !== "otp") {
      console.log(`- ${label}: Paystack status "${onRecord.data.status}". Reconciliation will apply it.`);
      continue;
    }

    console.log(`- ${label}: Paystack is holding it for an OTP.`);
    const answer = await ask("  Confirm this transfer now, so it is paid? Paystack will send a new code. [y/N] ");
    if (!/^y(es)?$/i.test(answer)) {
      console.log("  Left as is. It stays pending in PaySplit (the money stays on hold, and is not shown as sent).");
      continue;
    }
    const resent = await paystack("POST", "/transfer/resend_otp", { transfer_code: onRecord.data.transfer_code, reason: "transfer" });
    if (!resent.status) {
      console.log(`  Paystack would not send a code: ${resent.message}. Left pending.`);
      continue;
    }
    console.log(`  ${resent.message}`);
    const otp = await askCode("  Enter the transfer code: ");
    const finalized = await paystack<{ status: string }>("POST", "/transfer/finalize_transfer", { transfer_code: onRecord.data.transfer_code, otp });
    console.log(finalized.status ? `  Paystack status is now "${finalized.data?.status}".` : `  Paystack did not accept it: ${finalized.message}. Left pending.`);
  }
}

async function main() {
  if (!key) fail("PAYSTACK_SECRET_KEY is not set in .env.local.");
  const mode = key.startsWith("sk_test_") ? "TEST" : key.startsWith("sk_live_") ? "LIVE" : null;
  if (!mode) fail("PAYSTACK_SECRET_KEY doesn't look like a Paystack secret key.");
  console.log(`Paystack ${mode} mode.`);
  if (mode === "LIVE" && (await ask("This changes your LIVE Paystack account. Type LIVE to continue: ")) !== "LIVE") fail("Stopped.");

  await disableOtp();
  await releaseStuckTransfers();

  // Step 5: PaySplit applies Paystack's answer (only transfers quiet for a minute are checked).
  const { checked } = await reconcileOpenTransfers();
  const stillOpen = await db()
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.type, "beneficiary_transfer"), inArray(transactions.status, ["pending", "retrying"])));
  console.log(`\nReconciled ${checked} transfer(s). Still pending: ${stillOpen.length}.`);
  if (stillOpen.length > 0) {
    console.log("A transfer confirmed just now settles when Paystack's webhook arrives, or at the next scheduled reconciliation. Run this script again to re-check.");
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => fail(error instanceof Error ? error.message : String(error)))
  .finally(() => rl.close());
