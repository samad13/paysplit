import { paymentProvider } from "./providers";

type Bank = { name: string; code: string };
let cache: { banks: Bank[]; at: number } | undefined;

/** The provider's bank list changes rarely; keep it in memory for an hour. */
export async function listBanks(): Promise<Bank[]> {
  if (!cache || Date.now() - cache.at > 60 * 60 * 1000) {
    cache = { banks: await paymentProvider().listBanks(), at: Date.now() };
  }
  return cache.banks;
}
