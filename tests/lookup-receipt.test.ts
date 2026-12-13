import { describe, expect, it } from "vitest";
import { issueLookupReceipt, readLookupReceipt } from "@/server/lookup-receipt";
import "./helpers"; // sets the test environment (PAYSTACK_SECRET_KEY)

const details = { userId: "user-1", bankCode: "044", accountNumber: "0123456789" };
const receipt = issueLookupReceipt({ ...details, accountName: "ADA OBI" });

describe("account lookup receipts", () => {
  it("give back the verified name for the same user and account", () => {
    expect(readLookupReceipt(receipt, details)).toBe("ADA OBI");
  });

  it("are refused for another user, bank or account number", () => {
    expect(readLookupReceipt(receipt, { ...details, userId: "user-2" })).toBeNull();
    expect(readLookupReceipt(receipt, { ...details, bankCode: "058" })).toBeNull();
    expect(readLookupReceipt(receipt, { ...details, accountNumber: "9999999999" })).toBeNull();
  });

  it("are refused when the name or signature is altered", () => {
    const [payload, signature] = receipt.split(".");
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    const forged = Buffer.from(JSON.stringify({ ...data, accountName: "MALLORY" })).toString("base64url");
    expect(readLookupReceipt(`${forged}.${signature}`, details)).toBeNull();
    expect(readLookupReceipt(`${payload}.${signature.slice(0, -2)}AA`, details)).toBeNull();
    expect(readLookupReceipt(`${payload}`, details)).toBeNull();
  });

  it("expire after 30 minutes", () => {
    const issuedAt = Date.now();
    const old = issueLookupReceipt({ ...details, accountName: "ADA OBI" }, issuedAt);
    expect(readLookupReceipt(old, details, issuedAt + 29 * 60_000)).toBe("ADA OBI");
    expect(readLookupReceipt(old, details, issuedAt + 31 * 60_000)).toBeNull();
  });

  it("ignore anything that is not a receipt", () => {
    for (const junk of [null, undefined, 42, "", "a.b.c", "x".repeat(5000)]) expect(readLookupReceipt(junk, details)).toBeNull();
  });
});
