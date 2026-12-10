/** All scheduling and display uses the launch market's timezone. */
export const TIME_ZONE = "Africa/Lagos";

const dateTime = new Intl.DateTimeFormat("en-NG", { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const dateOnly = new Intl.DateTimeFormat("en-NG", { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric" });

export const formatDateTime = (date: Date) => dateTime.format(date);
export const formatDate = (date: Date) => dateOnly.format(date);

/** "Nov 21, 2025", as the dashboard design writes dates. Use timeZone "UTC" for calendar dates. */
export const formatShortDate = (date: Date, timeZone = TIME_ZONE) =>
  new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric", year: "numeric" }).format(date);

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

/** "Good morning" / "Good afternoon" / "Good evening", by the hour in Lagos. */
export function greeting(now = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "numeric", hourCycle: "h23" }).format(now));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

/** 1 -> "1st", 22 -> "22nd". */
export const ordinal = (n: number) => {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th"}`;
};

/** Today in Lagos as ["Saturday,", "December 25th, 2025"]. */
export function longDateParts(now = new Date()): [weekday: string, rest: string] {
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, ...options }).format(now);
  const { year, day } = todayInLagos(now);
  return [`${part({ weekday: "long" })},`, `${part({ month: "long" })} ${ordinal(day)}, ${year}`];
}

/** Short month label for a "YYYY-MM" key: "Dec 25". */
export function monthLabel(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short" }).format(new Date(Date.UTC(year, month - 1, 1))) + ` ${String(year).slice(2)}`;
}

/** Long month label for a "YYYY-MM" key: "December 2025". */
export function monthLabelLong(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(year, month - 1, 1)));
}

export function daysUntil(date: Date, now = new Date()): number {
  const today = todayInLagos(now);
  return Math.round((date.getTime() - Date.UTC(today.year, today.month - 1, today.day)) / 86_400_000);
}
