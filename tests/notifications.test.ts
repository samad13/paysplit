import { and, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { monthLabelLong, todayInLagos } from "@/lib/dates";
import type { Db } from "@/server/db";
import { collectionAccounts, notifications } from "@/server/db/schema";
import { sendWelcome } from "@/server/notify";
import { handlePaymentWebhook } from "@/server/payins";
import { sendMonthlySummaries } from "@/server/scheduler";
import { runSplit } from "@/server/split/execute";
import { addBeneficiaryRule, addWalletRule, createTestDb, type FakePaymentProvider, payInEvent, seedUser, useFakeProvider } from "./helpers";

const NAIRA = 100;
let db: Db;
let provider: FakePaymentProvider;

beforeAll(async () => {
  db = await createTestDb();
});
beforeEach(() => {
  provider = useFakeProvider();
});

async function paySalary(userId: string, amountMinor: number) {
  const [account] = await db.select().from(collectionAccounts).where(eq(collectionAccounts.userId, userId));
  const event = payInEvent(provider, { accountNumber: account.accountNumber!, amountMinor, reference: `ref_${Math.random().toString(36).slice(2)}` });
  const { payInId } = await handlePaymentWebhook(event.rawBody, event.signature);
  return payInId!;
}

function ofType(userId: string, type: string) {
  return db.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.type, type)));
}

/** Noon UTC on the 1st of next month: "this month" becomes last month. */
function firstOfNextMonth() {
  const { year, month } = todayInLagos();
  return new Date(Date.UTC(month === 12 ? year + 1 : year, month === 12 ? 0 : month, 1, 12));
}
const thisMonthKey = () => {
  const { year, month } = todayInLagos();
  return `${year}-${String(month).padStart(2, "0")}`;
};

describe("monthly split summary", () => {
  it("sums last month's successful splits, once per user per month", async () => {
    const userId = await seedUser(db);
    await addWalletRule(db, userId, { name: "Savings", method: "percentage", value: 2_000, priority: 1 });
    await addBeneficiaryRule(db, userId, { name: "Mum", method: "fixed", value: 50_000 * NAIRA, priority: 2 });
    await runSplit({ payInId: await paySalary(userId, 500_000 * NAIRA), trigger: "auto" });

    await sendMonthlySummaries(firstOfNextMonth());
    await sendMonthlySummaries(firstOfNextMonth()); // a repeated daily run

    const sent = await ofType(userId, "monthly_summary");
    expect(sent).toHaveLength(1);
    expect(sent[0].title).toBe(`Your ${monthLabelLong(thisMonthKey())} split summary`);
    expect(sent[0].body).toContain("₦500,000.00 in salary across 1 split");
    expect(sent[0].body).toContain("₦100,000.00 went to your wallets");
    expect(sent[0].body).toContain("₦50,000.00 to your beneficiaries");
    expect(sent[0].body).toContain("₦350,000.00 stayed in your salary account");
    expect(sent[0].link).toMatch(new RegExp(`^/statement\\?from=${thisMonthKey()}-01&to=${thisMonthKey()}-\\d\\d$`));
  });

  it("tells a user with salary but no split that nothing was split", async () => {
    const userId = await seedUser(db);
    await paySalary(userId, 200_000 * NAIRA);
    await sendMonthlySummaries(firstOfNextMonth());
    const [summary] = await ofType(userId, "monthly_summary");
    expect(summary.body).toMatch(/No split ran/);
  });

  it("sends nothing for a month without activity", async () => {
    const userId = await seedUser(db);
    await paySalary(userId, 200_000 * NAIRA);
    await sendMonthlySummaries(new Date()); // looks at last month, when this user had nothing
    expect(await ofType(userId, "monthly_summary")).toHaveLength(0);
  });
});

describe("welcome notification", () => {
  it("is sent once per account", async () => {
    const userId = await seedUser(db);
    expect(await sendWelcome(userId)).toBe(true);
    expect(await sendWelcome(userId)).toBe(false);
    expect(await ofType(userId, "welcome")).toHaveLength(1);
  });
});
