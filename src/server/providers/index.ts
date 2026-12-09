import { env } from "../env";
import { DojahProvider } from "./dojah";
import { PaystackProvider } from "./paystack";
import type { PaymentProvider, VerificationProvider } from "./types";

/**
 * The region router. Adding a market means adding an adapter and a line here;
 * nothing in the core changes.
 */

export const SUPPORTED_COUNTRIES = [{ code: "NG", name: "Nigeria", dialCode: "+234" }] as const;

type Registry = { payment?: PaymentProvider; verification: Record<string, VerificationProvider> };
const globalForProviders = globalThis as unknown as { __paysplitProviders?: Registry };
const registry = (globalForProviders.__paysplitProviders ??= { verification: {} });

export function paymentProvider(): PaymentProvider {
  return (registry.payment ??= new PaystackProvider(env().PAYSTACK_SECRET_KEY));
}

export function verificationProviderFor(country: string | null): VerificationProvider | null {
  if (!country) return null;
  if (!registry.verification[country] && country === "NG") {
    const e = env();
    registry.verification.NG = new DojahProvider({ baseUrl: e.DOJAH_BASE_URL, appId: e.DOJAH_APP_ID, secretKey: e.DOJAH_SECRET_KEY });
  }
  return registry.verification[country] ?? null;
}

/** Tests inject fakes here. */
export function setProviders(next: { payment?: PaymentProvider; verification?: Record<string, VerificationProvider> }) {
  if (next.payment) registry.payment = next.payment;
  if (next.verification) registry.verification = next.verification;
}

export * from "./types";
