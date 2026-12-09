import { and, eq, isNotNull } from "drizzle-orm";
import { daysUntil, formatCalendarDate, nextSalaryDate } from "@/lib/dates";
import { db } from "./db";
import { profiles } from "./db/schema";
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
  return { transfersChecked: reconciled.checked, splitsRun: caughtUp.ran, remindersSent: reminded };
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
