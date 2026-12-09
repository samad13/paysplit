import { z } from "zod";
import { todayInLagos } from "./dates";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const blankToUndefined = (value: unknown) => (value === "" ? undefined : value);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema.optional().catch(undefined));

/** Query-string filters for the transaction list and statements. Bad values are ignored, not errors. */
const schema = z.object({
  q: optional(z.string().max(80)),
  type: optional(z.enum(["salary_in", "wallet_allocation", "beneficiary_transfer", "wallet_to_salary"])),
  status: optional(z.enum(["pending", "retrying", "success", "failed", "reversed"])),
  walletId: optional(z.uuid()),
  beneficiaryId: optional(z.uuid()),
  from: optional(day),
  to: optional(day),
  page: z.preprocess(blankToUndefined, z.coerce.number().int().min(1).max(10_000).catch(1)),
});

export type RawQuery = Record<string, string | string[] | undefined>;

/** A calendar day in Lagos (UTC+1, no daylight saving) as an instant. */
const lagosMidnight = (date: string, addDays = 0) => new Date(new Date(`${date}T00:00:00+01:00`).getTime() + addDays * 86_400_000);

export function parseTransactionQuery(query: RawQuery) {
  const flat = Object.fromEntries(Object.entries(query).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]));
  const parsed = schema.parse(flat);
  return {
    raw: parsed,
    page: parsed.page,
    filters: {
      search: parsed.q,
      type: parsed.type,
      status: parsed.status,
      walletId: parsed.walletId,
      beneficiaryId: parsed.beneficiaryId,
      from: parsed.from ? lagosMidnight(parsed.from) : undefined,
      to: parsed.to ? lagosMidnight(parsed.to, 1) : undefined, // inclusive of the "to" day
    },
  };
}

/** Statement period: the given dates, or the current month to date. */
export function statementPeriod(query: RawQuery) {
  const { raw } = parseTransactionQuery(query);
  const today = todayInLagos();
  const pad = (n: number) => String(n).padStart(2, "0");
  const from = raw.from ?? `${today.year}-${pad(today.month)}-01`;
  const to = raw.to ?? `${today.year}-${pad(today.month)}-${pad(today.day)}`;
  return { from, to, fromDate: lagosMidnight(from), toDate: lagosMidnight(to, 1) };
}
