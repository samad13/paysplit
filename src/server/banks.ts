import { paymentProvider } from "./providers";

type Bank = { name: string; code: string };
let cache: { banks: Bank[]; at: number } | undefined;

/** Paystack test-mode bank: account 0000000000 resolves to "TEST ACCOUNT 0000000000", without the daily cap. */
export const TEST_BANK: Bank = { name: "Paystack Test Bank (test mode)", code: "001" };

/**
 * The provider's bank list changes rarely; keep it in memory for an hour.
 * PaySplit only runs with a Paystack test key (see env.ts), where lookups at real
 * banks are capped at 3 a day. The test bank has no cap, so it is offered first.
 */
export async function listBanks(): Promise<Bank[]> {
  if (!cache || Date.now() - cache.at > 60 * 60 * 1000) {
    const real = (await paymentProvider().listBanks()).filter((b) => b.code !== TEST_BANK.code);
    cache = { banks: [TEST_BANK, ...real], at: Date.now() };
  }
  return cache.banks;
}
