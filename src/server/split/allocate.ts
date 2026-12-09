import { percentageOf } from "@/lib/money";

/**
 * The allocation engine. Pure: no database, no provider, no clock.
 *
 * Rules (PRD FR-15, FR-19):
 *  - Rules run in ascending priority (1 first); ties go to the older rule.
 *  - A percentage is always taken of the ORIGINAL salary payment, so it does
 *    not shrink as earlier rules consume funds. It is rounded down to the kobo.
 *  - Each rule is checked against what is left after earlier allocations.
 *    A rule that cannot be funded IN FULL is skipped, never part-paid, and
 *    evaluation continues with the next rule.
 *  - Whatever is not allocated stays in the salary account.
 */

export type RuleInput = {
  id: string;
  method: "fixed" | "percentage";
  /** Kobo for fixed, basis points for percentage. */
  value: number;
  priority: number;
  createdAt: Date;
};

export type PlannedItem = {
  ruleId: string;
  requestedMinor: number;
  allocatedMinor: number;
  availableBeforeMinor: number;
  outcome: "allocated" | "skipped";
  skipReason: "insufficient_funds" | "zero_amount" | null;
};

export type SplitPlan = {
  items: PlannedItem[];
  totalAllocatedMinor: number;
  remainderMinor: number;
};

export function sortRules<T extends Pick<RuleInput, "priority" | "createdAt" | "id">>(rules: T[]): T[] {
  return [...rules].sort(
    (a, b) =>
      a.priority - b.priority ||
      a.createdAt.getTime() - b.createdAt.getTime() ||
      a.id.localeCompare(b.id), // total order, so the plan is deterministic
  );
}

export function planSplit(input: {
  /** The confirmed salary payment: the base for percentages. */
  salaryMinor: number;
  /** Funds that may actually be distributed (never more than the salary). */
  availableMinor: number;
  rules: RuleInput[];
}): SplitPlan {
  const { salaryMinor } = input;
  for (const n of [salaryMinor, input.availableMinor]) {
    if (!Number.isSafeInteger(n) || n < 0) throw new Error("Amounts must be non-negative integers");
  }

  let remaining = Math.min(input.availableMinor, salaryMinor);
  const distributable = remaining;
  const items: PlannedItem[] = [];

  for (const rule of sortRules(input.rules)) {
    const requested = rule.method === "fixed" ? rule.value : percentageOf(salaryMinor, rule.value);
    const base = { ruleId: rule.id, requestedMinor: requested, availableBeforeMinor: remaining };

    if (requested <= 0) {
      items.push({ ...base, allocatedMinor: 0, outcome: "skipped", skipReason: "zero_amount" });
    } else if (requested > remaining) {
      items.push({ ...base, allocatedMinor: 0, outcome: "skipped", skipReason: "insufficient_funds" });
    } else {
      remaining -= requested;
      items.push({ ...base, allocatedMinor: requested, outcome: "allocated", skipReason: null });
    }
  }

  return { items, totalAllocatedMinor: distributable - remaining, remainderMinor: remaining };
}
