/**
 * Money is always an integer number of minor units (kobo). Nothing in the
 * system does arithmetic on decimal naira; decimals exist only at the edges
 * (parsing user input, formatting for display).
 */

export const CURRENCY = "NGN";
export const MAX_AMOUNT_MINOR = 1_000_000_000_00; // ₦1bn per single amount

/** Percentages are stored as basis points: 10% = 1000, 12.5% = 1250. */
export const BPS_SCALE = 10_000;

const AMOUNT_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;
const PERCENT_PATTERN = /^\d{1,3}(\.\d{1,2})?$/;

/** Parse "1,250.50" into 125050 without ever touching a float. */
export function parseAmountToMinor(input: string): number | null {
  const cleaned = input.replace(/[,\s₦]/g, "");
  if (!AMOUNT_PATTERN.test(cleaned)) return null;
  const [whole, fraction = ""] = cleaned.split(".");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(minor) ? minor : null;
}

/** Parse "12.5" (percent) into 1250 basis points. */
export function parsePercentToBps(input: string): number | null {
  const cleaned = input.replace(/[%\s]/g, "");
  if (!PERCENT_PATTERN.test(cleaned)) return null;
  const [whole, fraction = ""] = cleaned.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

/** "₦1,250.50". With `trim`, whole-naira amounts drop the kobo: "₦850,000". */
export function formatMoney(minor: number, { trim = false } = {}): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100).toLocaleString("en-NG");
  const fraction = String(abs % 100).padStart(2, "0");
  return trim && fraction === "00" ? `${sign}₦${whole}` : `${sign}₦${whole}.${fraction}`;
}

/** Chart labels only: "₦65K", "-₦1.2M". Never used where exact money matters. */
export function formatMoneyCompact(minor: number): string {
  const sign = minor < 0 ? "-" : "";
  const naira = Math.abs(minor) / 100;
  return `${sign}₦${new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(naira)}`;
}

/** Plain decimal for inputs and CSV: 125050 -> "1250.50". */
export function minorToDecimal(minor: number): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function formatBps(bps: number): string {
  const whole = Math.floor(bps / 100);
  const fraction = bps % 100;
  return fraction === 0 ? `${whole}%` : `${whole}.${String(fraction).padStart(2, "0").replace(/0$/, "")}%`;
}

/**
 * Share of an amount, rounded DOWN to the kobo. Rounding down means the sum
 * of percentage allocations can never exceed the salary; the fraction of a
 * kobo that is not allocated simply stays in the salary account.
 */
export function percentageOf(amountMinor: number, bps: number): number {
  return Number((BigInt(amountMinor) * BigInt(bps)) / BigInt(BPS_SCALE));
}
