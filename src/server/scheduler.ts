import { and, count, eq, gte, isNotNull, lt, sql } from "drizzle-orm";
import { daysUntil, formatCalendarDate, monthLabelLong, nextSalaryDate, todayInLagos } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { db } from "./db";
import { profiles, splitExecutions, transactions } from "./db/schema";
import { notify } from "./notify";
import { runMissedAutoSplits } from "./split/execute";
import { reconcileOpenTransfers } from "./transfers";

/**
 * The daily job. Every step is idempotent, so running it twice, or twice at
 * once, is harmless: splits are unique per pay-in, settlement is a
 * compare-and-set, and reminders are de-duplicated per salary date.
 */
export async function runScheduledJobs() {
  const reconciled = await reconcileOpenTransfers();
  const caughtUp = await runMissedAutoSplits();
  const reminded = await sendSalaryReminders();
  const summaries = await sendMonthlySummaries();
  return { transfersChecked: reconciled.checked, splitsRun: caughtUp.ran, remindersSent: reminded, monthlySummariesSent: summaries };
}

/** "Your salary is expected tomorrow" for verified users, once per salary date. */
async function sendSalaryReminders(): Promise<number> {
  const users = await db()
    .select({ id: profiles.id, salaryDay: profiles.salaryDay })
    .from(profiles)
    .where(and(eq(profiles.kycStatus, "approved"), isNotNull(profiles.salaryDay)));

  let sent = 0;
  for (const user of users) {
    const expected = nextSalaryDate(user.salaryDay!);
    if (daysUntil(expected) !== 1) continue;
    await notify({
      userId: user.id,
      type: "upcoming_split",
      title: "Salary expected tomorrow",
      body: `Your salary is expected on ${formatCalendarDate(expected)}. When it arrives, your active rules will split it automatically. Review them if anything has changed.`,
      link: "/split",
      dedupeKey: `reminder:${user.id}:${expected.toISOString().slice(0, 10)}`,
    });
    sent += 1;
  }
  return sent;
}

/**
 * FR-24: a summary of last month's splits, for every user who had any.
 * Sent by the first daily run of the month; the dedupe key makes later runs
 * (and a run that is repeated) send nothing. Amounts come from successful
 * ledger-backed transactions only.
 */
export async function sendMonthlySummaries(now = new Date()): Promise<number> {
  const today = todayInLagos(now);
  const [year, month] = today.month === 1 ? [today.year - 1, 12] : [today.year, today.month - 1];
  const pad = (n: number) => String(n).padStart(2, "0");
  const key = `${year}-${pad(month)}`;
  // Lagos is UTC+1 with no daylight saving: midnight there is 23:00 UTC the day before.
  const start = new Date(Date.UTC(year, month - 1, 1, -1));
  const end = new Date(Date.UTC(today.year, today.month - 1, 1, -1));
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const sumOf = (type: "salary_in" | "wallet_allocation" | "beneficiary_transfer") =>
    sql<number>`coalesce(sum(case when ${transactions.type} = ${type} and ${transactions.status} = 'success' then ${transactions.amountMinor} else 0 end), 0)`.mapWith(Number);
  const [rows, executions] = await Promise.all([
    db()
      .select({ userId: transactions.userId, salaryMinor: sumOf("salary_in"), walletsMinor: sumOf("wallet_allocation"), beneficiariesMinor: sumOf("beneficiary_transfer") })
      .from(transactions)
      .where(and(gte(transactions.createdAt, start), lt(transactions.createdAt, end)))
      .groupBy(transactions.userId),
    db()
      .select({ userId: splitExecutions.userId, splits: count() })
      .from(splitExecutions)
      .where(and(gte(splitExecutions.createdAt, start), lt(splitExecutions.createdAt, end)))
      .groupBy(splitExecutions.userId),
  ]);
  const splitsBy = new Map(executions.map((e) => [e.userId, e.splits]));

  let sent = 0;
  for (const row of rows) {
    const splits = splitsBy.get(row.userId) ?? 0;
    if (splits === 0 && row.salaryMinor === 0) continue;
    const kept = Math.max(0, row.salaryMinor - row.walletsMinor - row.beneficiariesMinor);
    const body =
      splits === 0
        ? `In ${monthLabelLong(key)} you received ${formatMoney(row.salaryMinor)} in salary. No split ran, so it is all still in your salary account. Activate a rule to split your next salary automatically.`
        : `In ${monthLabelLong(key)} you received ${formatMoney(row.salaryMinor)} in salary across ${splits} split${splits === 1 ? "" : "s"}: ${formatMoney(row.walletsMinor)} went to your wallets, ${formatMoney(row.beneficiariesMinor)} to your beneficiaries, and ${formatMoney(kept)} stayed in your salary account.`;
    const created = await notify({
      userId: row.userId,
      type: "monthly_summary",
      title: `Your ${monthLabelLong(key)} split summary`,
      body,
      link: `/statement?from=${key}-01&to=${key}-${pad(lastDay)}`,
      dedupeKey: `monthly:${row.userId}:${key}`,
    });
    if (created) sent += 1;
  }
  return sent;
}
