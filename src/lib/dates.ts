/** All scheduling and display uses the launch market's timezone. */
export const TIME_ZONE = "Africa/Lagos";

const dateTime = new Intl.DateTimeFormat("en-NG", { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const dateOnly = new Intl.DateTimeFormat("en-NG", { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric" });

export const formatDateTime = (date: Date) => dateTime.format(date);
export const formatDate = (date: Date) => dateOnly.format(date);

/** Today's calendar date in Lagos. */
export function todayInLagos(now = new Date()): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/**
 * Next date on which salary is expected. If the chosen day does not exist in
 * a month (e.g. the 31st in June), the last day of that month is used.
 * Returned as a UTC-midnight date for the Lagos calendar day.
 */
export function nextSalaryDate(salaryDay: number, now = new Date()): Date {
  const today = todayInLagos(now);
  let { year, month } = today;
  let day = Math.min(salaryDay, daysInMonth(year, month));
  if (day < today.day) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    day = Math.min(salaryDay, daysInMonth(year, month));
  }
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatCalendarDate(date: Date): string {
  return new Intl.DateTimeFormat("en-NG", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(date);
}

export function daysUntil(date: Date, now = new Date()): number {
  const today = todayInLagos(now);
  return Math.round((date.getTime() - Date.UTC(today.year, today.month - 1, today.day)) / 86_400_000);
}
