import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import { env } from "./env";

/**
 * A server-signed note that says "for this user, this bank account belongs to
 * this name", issued after a successful account lookup. Saving a beneficiary
 * accepts it instead of asking the bank again: Paystack's test mode allows
 * only 3 lookups a day at real banks, so a second lookup on save could fail.
 *
 * The browser only carries the receipt. It cannot change the name, bank,
 * account or user without breaking the signature, and receipts expire.
 */
const VALID_FOR_MS = 30 * 60 * 1000;

type Receipt = { userId: string; bankCode: string; accountNumber: string; accountName: string };

function signingKey(): Buffer {
  // A key of its own, derived from a server-only secret, so a receipt is useless for anything else.
  return Buffer.from(hkdfSync("sha256", env().PAYSTACK_SECRET_KEY, "paysplit", "account-lookup-receipt/v1", 32));
}

function sign(payload: string): Buffer {
  return createHmac("sha256", signingKey()).update(payload).digest();
}

export function issueLookupReceipt(receipt: Receipt, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ ...receipt, exp: now + VALID_FOR_MS })).toString("base64url");
  return `${payload}.${sign(payload).toString("base64url")}`;
}

/** The verified account name, or null when the receipt is missing, altered, expired or for other details. */
export function readLookupReceipt(token: unknown, expected: Omit<Receipt, "accountName">, now = Date.now()): string | null {
  if (typeof token !== "string" || token.length > 2048) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;

  const given = Buffer.from(signature, "base64url");
  const wanted = sign(payload);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;

  let data: Partial<Receipt & { exp: number }>;
  try {
    data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof data.exp !== "number" || data.exp < now) return null;
  if (data.userId !== expected.userId || data.bankCode !== expected.bankCode || data.accountNumber !== expected.accountNumber) return null;
  return typeof data.accountName === "string" && data.accountName ? data.accountName : null;
}
