import { describe, expect, it } from "vitest";
import { formatBps, formatMoney, parseAmountToMinor, parsePercentToBps, percentageOf } from "@/lib/money";
import { planSplit, type RuleInput } from "@/server/split/allocate";
import { deriveExecutionStatus } from "@/server/split/status";

const NAIRA = 100;
let clock = 0;
const rule = (id: string, method: "fixed" | "percentage", value: number, priority: number): RuleInput => ({
  id,
  method,
  value,
  priority,
  createdAt: new Date(2026, 0, 1, 0, 0, clock++),
});

describe("money", () => {
  it("parses decimal input to kobo without floats", () => {
    expect(parseAmountToMinor("600,000")).toBe(60_000_000);
    expect(parseAmountToMinor("0.1")).toBe(10);
    expect(parseAmountToMinor("1234.56")).toBe(123_456);
    expect(parseAmountToMinor("19.99")).toBe(1999); // 19.99 * 100 is 1998.9999... in floating point
    expect(parseAmountToMinor("1.234")).toBeNull();
    expect(parseAmountToMinor("-5")).toBeNull();
    expect(parseAmountToMinor("abc")).toBeNull();
  });

  it("parses percentages to basis points and formats both ways", () => {
    expect(parsePercentToBps("10")).toBe(1000);
    expect(parsePercentToBps("12.5")).toBe(1250);
    expect(formatBps(1250)).toBe("12.5%");
    expect(formatBps(1000)).toBe("10%");
    expect(formatMoney(60_000_000)).toBe("₦600,000.00");
  });

  it("rounds a percentage share down to the kobo", () => {
    expect(percentageOf(100_001, 3333)).toBe(33_330); // 33330.33 kobo -> 33330
    expect(percentageOf(1, 5000)).toBe(0);
  });
});

describe("planSplit", () => {
  it("handles the example from the brief", () => {
    const plan = planSplit({
      salaryMinor: 600_000 * NAIRA,
      availableMinor: 600_000 * NAIRA,
      rules: [
        rule("tithe", "percentage", 1000, 1),
        rule("mother", "fixed", 100_000 * NAIRA, 2),
        rule("brother", "fixed", 50_000 * NAIRA, 3),
        rule("savings", "fixed", 200_000 * NAIRA, 4),
      ],
    });
    expect(plan.items.map((i) => i.allocatedMinor / NAIRA)).toEqual([60_000, 100_000, 50_000, 200_000]);
    expect(plan.totalAllocatedMinor).toBe(410_000 * NAIRA);
    expect(plan.remainderMinor).toBe(190_000 * NAIRA);
  });

  it("takes percentages of the original salary, not of what is left", () => {
    const plan = planSplit({
      salaryMinor: 1000 * NAIRA,
      availableMinor: 1000 * NAIRA,
      rules: [rule("a", "fixed", 500 * NAIRA, 1), rule("b", "percentage", 2000, 2)],
    });
    expect(plan.items[1].allocatedMinor).toBe(200 * NAIRA);
  });

  it("skips a rule that cannot be funded in full and carries on", () => {
    const plan = planSplit({
      salaryMinor: 1000 * NAIRA,
      availableMinor: 1000 * NAIRA,
      rules: [rule("a", "fixed", 700 * NAIRA, 1), rule("too-big", "fixed", 400 * NAIRA, 2), rule("c", "fixed", 300 * NAIRA, 3)],
    });
    expect(plan.items.map((i) => i.outcome)).toEqual(["allocated", "skipped", "allocated"]);
    expect(plan.items[1]).toMatchObject({ skipReason: "insufficient_funds", requestedMinor: 400 * NAIRA, availableBeforeMinor: 300 * NAIRA, allocatedMinor: 0 });
    expect(plan.remainderMinor).toBe(0);
  });

  it("orders by priority, then by age", () => {
    const older = rule("older", "fixed", 60, 2);
    const newer = rule("newer", "fixed", 60, 2);
    const first = rule("first", "fixed", 10, 1);
    const plan = planSplit({ salaryMinor: 100, availableMinor: 100, rules: [newer, older, first] });
    expect(plan.items.map((i) => i.ruleId)).toEqual(["first", "older", "newer"]);
    expect(plan.items.map((i) => i.outcome)).toEqual(["allocated", "allocated", "skipped"]);
  });

  it("never distributes more than the funds actually available", () => {
    const plan = planSplit({
      salaryMinor: 1000,
      availableMinor: 400, // part of the salary is already gone
      rules: [rule("a", "percentage", 5000, 1), rule("b", "fixed", 300, 2)],
    });
    expect(plan.items.map((i) => i.outcome)).toEqual(["skipped", "allocated"]);
    expect(plan.totalAllocatedMinor).toBe(300);
    expect(plan.remainderMinor).toBe(100);
  });

  it("rounds every percentage down, so shares that add up to 100% never exceed the salary", () => {
    // 50% + 50% of an odd amount: rounding up would need 102 kobo out of 101.
    const halves = planSplit({ salaryMinor: 101, availableMinor: 101, rules: [rule("h1", "percentage", 5000, 1), rule("h2", "percentage", 5000, 2)] });
    expect(halves.items.map((i) => i.allocatedMinor)).toEqual([50, 50]);
    expect(halves.remainderMinor).toBe(1);

    // Three thirds (33.33% each) plus 0.01% of 1,000.01 naira: every share is floored to the kobo.
    const thirds = planSplit({
      salaryMinor: 100_001,
      availableMinor: 100_001,
      rules: [rule("t1", "percentage", 3333, 1), rule("t2", "percentage", 3333, 2), rule("t3", "percentage", 3333, 3), rule("t4", "percentage", 1, 4)],
    });
    expect(thirds.items.map((i) => i.allocatedMinor)).toEqual([33_330, 33_330, 33_330, 10]);
    expect(thirds.totalAllocatedMinor).toBe(100_000);
    expect(thirds.totalAllocatedMinor).toBeLessThanOrEqual(100_001);
    expect(thirds.remainderMinor).toBe(1);
  });

  it("skips a percentage that rounds to nothing", () => {
    const plan = planSplit({ salaryMinor: 50, availableMinor: 50, rules: [rule("tiny", "percentage", 1, 1)] });
    expect(plan.items[0]).toMatchObject({ outcome: "skipped", skipReason: "zero_amount" });
  });

  it("conserves money for any set of rules", () => {
    let seed = 42;
    const random = (max: number) => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) % max;
    for (let run = 0; run < 500; run++) {
      const salary = random(100_000_000) + 1;
      const available = random(salary + 1);
      const rules = Array.from({ length: random(8) }, (_, i) =>
        random(2) === 0 ? rule(`r${i}`, "percentage", random(10_000) + 1, random(10) + 1) : rule(`r${i}`, "fixed", random(salary) + 1, random(10) + 1),
      );
      const plan = planSplit({ salaryMinor: salary, availableMinor: available, rules });
      const allocated = plan.items.reduce((sum, i) => sum + i.allocatedMinor, 0);

      expect(allocated).toBe(plan.totalAllocatedMinor);
      expect(allocated + plan.remainderMinor).toBe(available);
      expect(plan.remainderMinor).toBeGreaterThanOrEqual(0);
      for (const item of plan.items) {
        expect(Number.isInteger(item.allocatedMinor)).toBe(true);
        expect([0, item.requestedMinor]).toContain(item.allocatedMinor); // all or nothing
      }
    }
  });
});

describe("deriveExecutionStatus", () => {
  const item = (outcome: "allocated" | "skipped", transactionStatus: string | null) => ({ outcome, transactionStatus });
  it("is pending while any payout is unconfirmed", () => {
    expect(deriveExecutionStatus([item("allocated", "success"), item("allocated", "pending")])).toBe("pending");
  });
  it("is successful only when everything succeeded", () => {
    expect(deriveExecutionStatus([item("allocated", "success"), item("allocated", "success")])).toBe("successful");
    expect(deriveExecutionStatus([item("allocated", "success"), item("skipped", null)])).toBe("partially_completed");
    expect(deriveExecutionStatus([item("allocated", "success"), item("allocated", "failed")])).toBe("partially_completed");
  });
  it("is failed when nothing succeeded", () => {
    expect(deriveExecutionStatus([item("allocated", "failed"), item("skipped", null)])).toBe("failed");
  });
});
