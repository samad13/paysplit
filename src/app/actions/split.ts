"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/form";
import { BPS_SCALE, MAX_AMOUNT_MINOR, parseAmountToMinor, parsePercentToBps } from "@/lib/money";
import { returnPath, runAction } from "@/server/action";
import { db } from "@/server/db";
import { beneficiaries, splitRules, wallets } from "@/server/db/schema";
import { simulatePayIn } from "@/server/payins";
import { runSplit } from "@/server/split/execute";
import { audit, rateLimit, UserError } from "@/server/support";
import { retryTransfer as retryTransferCore } from "@/server/transfers";

const id = z.uuid();

const ruleSchema = z.object({
  id: z.uuid().optional().or(z.literal("").transform(() => undefined)),
  name: z.string().trim().min(1, "Give the rule a name").max(60),
  /** "wallet:<uuid>" or "beneficiary:<uuid>" */
  destination: z.string().regex(/^(wallet|beneficiary):[0-9a-f-]{36}$/, "Choose where the money goes"),
  method: z.enum(["fixed", "percentage"], "Choose fixed amount or percentage"),
  value: z.string().trim().min(1, "Enter a value"),
  priority: z.coerce.number().int().min(1, "Priority is 1 (first) to 10").max(10, "Priority is 1 (first) to 10"),
  intent: z.enum(["draft", "activate"]),
});

export async function saveRule(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, ruleSchema, async (user, input) => {
    const value = input.method === "fixed" ? parseAmountToMinor(input.value) : parsePercentToBps(input.value);
    if (value === null || value <= 0 || value > (input.method === "fixed" ? MAX_AMOUNT_MINOR : BPS_SCALE)) {
      return {
        error: "Please check the highlighted fields.",
        fieldErrors: { value: input.method === "fixed" ? "Enter a positive amount, e.g. 100000" : "Enter a percentage above 0 and up to 100, e.g. 10 or 12.5" },
      };
    }

    const [destinationType, destinationId] = input.destination.split(":") as ["wallet" | "beneficiary", string];
    const table = destinationType === "wallet" ? wallets : beneficiaries;
    const [destination] = await db()
      .select({ id: table.id })
      .from(table)
      .where(and(eq(table.id, destinationId), eq(table.userId, user.id), isNull(table.archivedAt)));
    if (!destination) throw new UserError("That destination no longer exists.");

    // One live rule per destination (also enforced by a unique index).
    const column = destinationType === "wallet" ? splitRules.walletId : splitRules.beneficiaryId;
    const [clash] = await db().select({ id: splitRules.id }).from(splitRules).where(and(eq(column, destinationId), isNull(splitRules.deletedAt)));
    if (clash && clash.id !== input.id) throw new UserError("This destination already has a rule. Edit that rule instead.");

    // Unverified users can save rules, but only as drafts.
    const verified = user.kycStatus === "approved";
    const status = input.intent === "activate" && verified ? "active" : input.intent === "activate" ? "draft" : undefined;
    const fields = {
      name: input.name,
      destinationType,
      walletId: destinationType === "wallet" ? destinationId : null,
      beneficiaryId: destinationType === "beneficiary" ? destinationId : null,
      method: input.method,
      value,
      priority: input.priority,
      updatedAt: new Date(),
    };

    let ruleId = input.id;
    if (ruleId) {
      const [updated] = await db()
        .update(splitRules)
        .set(status ? { ...fields, status } : fields)
        .where(and(eq(splitRules.id, ruleId), eq(splitRules.userId, user.id), isNull(splitRules.deletedAt)))
        .returning({ id: splitRules.id });
      if (!updated) throw new UserError("Rule not found.");
    } else {
      [{ id: ruleId }] = await db()
        .insert(splitRules)
        .values({ userId: user.id, ...fields, status: status ?? "draft" })
        .returning({ id: splitRules.id });
    }
    await audit(db(), { userId: user.id, action: input.id ? "rule.updated" : "rule.created", entityId: ruleId, metadata: { method: input.method, value, priority: input.priority, status } });
    revalidatePath("/", "layout");
    redirect(input.intent === "activate" && !verified ? "/split?notice=draft" : returnPath(formData, "/split"));
  });
}

export async function setRuleStatus(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, z.object({ id, status: z.enum(["active", "paused"]) }), async (user, input) => {
    if (input.status === "active" && user.kycStatus !== "approved") {
      throw new UserError("Complete identity verification to activate rules.");
    }
    const [updated] = await db()
      .update(splitRules)
      .set({ status: input.status, updatedAt: new Date() })
      .where(and(eq(splitRules.id, input.id), eq(splitRules.userId, user.id), isNull(splitRules.deletedAt)))
      .returning({ id: splitRules.id });
    if (!updated) throw new UserError("Rule not found.");
    await audit(db(), { userId: user.id, action: `rule.${input.status}`, entityId: input.id });
    revalidatePath("/", "layout");
  });
}

/** Soft delete: past executions keep pointing at the rule. */
export async function deleteRule(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, z.object({ id }), async (user, input) => {
    const [deleted] = await db()
      .update(splitRules)
      .set({ deletedAt: new Date(), status: "paused" })
      .where(and(eq(splitRules.id, input.id), eq(splitRules.userId, user.id), isNull(splitRules.deletedAt)))
      .returning({ id: splitRules.id });
    if (!deleted) throw new UserError("Rule not found.");
    await audit(db(), { userId: user.id, action: "rule.deleted", entityId: input.id });
    revalidatePath("/", "layout");
    redirect("/split");
  });
}

const BLOCKERS = {
  kyc_required: "Complete identity verification before running a split.",
  no_active_rules: "You have no active rules to run.",
  nothing_to_split: "There is no unallocated salary to split.",
};

export async function runNow(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, z.object({ payInId: id }), async (user, input) => {
    await rateLimit(`run:${user.id}`, 10, 60);
    const result = await runSplit({ payInId: input.payInId, trigger: "manual", userId: user.id });
    if (!result.ok) throw new UserError(BLOCKERS[result.blocker]);
    revalidatePath("/", "layout");
    redirect(`/split/executions/${result.executionId}`);
  });
}

export async function retryTransfer(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, z.object({ id }), async (user, input) => {
    await rateLimit(`retry:${user.id}`, 10, 60);
    await retryTransferCore(user.id, input.id);
    revalidatePath("/", "layout");
    return { ok: true, message: "Retry submitted. The status below is the latest we have." };
  });
}

/** Sandbox only: see server/payins.ts. Uses the same path as a real provider webhook. */
export async function simulateSalary(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, z.object({ amount: z.string() }), async (user, input) => {
    const amountMinor = parseAmountToMinor(input.amount);
    if (!amountMinor || amountMinor > MAX_AMOUNT_MINOR) throw new UserError("Enter a salary amount, e.g. 600000");
    await rateLimit(`simulate:${user.id}`, 10, 60 * 60);
    const { payInId } = await simulatePayIn(user.id, amountMinor);
    if (payInId) await runSplit({ payInId, trigger: "auto" });
    revalidatePath("/", "layout");
    return { ok: true, message: "Salary pay-in received and processed." };
  });
}
