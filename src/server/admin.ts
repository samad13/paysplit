import { and, count, desc, eq, gte, ilike, inArray, lt, or, sql, sum, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { formatBps, formatMoney, MAX_AMOUNT_MINOR } from "@/lib/money";
import { db } from "./db";
import { adminPayInRuns, collectionAccounts, payIns, profiles, splitExecutions, type Profile } from "./db/schema";
import { simulatePayIn } from "./payins";
import { planSplit } from "./split/allocate";
import { loadRunnableRules, runSplit, type SplitBlocker } from "./split/execute";
import { audit, log, newReference, UserError } from "./support";

type Account = typeof collectionAccounts.$inferSelect;

/** Who can receive an admin test pay-in, and in words why not. */
export type Eligibility = { eligible: true } | { eligible: false; reason: string };

export function payInEligibility(user: Pick<Profile, "kycStatus" | "role">, account: Pick<Account, "status"> | null | undefined): Eligibility {
  if (user.role !== "customer") return { eligible: false, reason: "Admin accounts cannot receive salary" };
  if (user.kycStatus !== "approved") return { eligible: false, reason: "Identity not verified" };
  if (!account) return { eligible: false, reason: "No salary account yet" };
  if (account.status === "failed") return { eligible: false, reason: "Salary account setup failed" };
  if (account.status !== "active") return { eligible: false, reason: "Salary account still being set up" };
  return { eligible: true };
}

const BLOCKER_TEXT: Record<SplitBlocker, string> = {
  kyc_required: "The user is not verified, so no split ran. The salary stays in their salary account.",
  no_active_rules: "The user has no active split rules, so the whole salary stays in their salary account.",
  nothing_to_split: "There was nothing left to split.",
};

export const ADMIN_SENDER = "PaySplit admin test pay-in";

async function loadCustomer(userId: string) {
  const [row] = await db()
    .select({ user: profiles, account: collectionAccounts })
    .from(profiles)
    .leftJoin(collectionAccounts, eq(collectionAccounts.userId, profiles.id))
    .where(eq(profiles.id, userId));
  if (!row || row.user.role !== "customer") throw new UserError("User not found.");
  return row;
}

/** What the split would do for this amount, with the same engine and nothing written. */
export async function previewAdminPayIn(userId: string, amountMinor: number) {
  const rules = await loadRunnableRules(db(), userId);
  const plan = planSplit({ salaryMinor: amountMinor, availableMinor: amountMinor, rules });
  const byId = new Map(rules.map((r) => [r.id, r]));
  return {
    rules,
    remainderMinor: plan.remainderMinor,
    items: plan.items.map((item) => {
      const rule = byId.get(item.ruleId)!;
      return { ...item, rule, ruleText: rule.method === "fixed" ? formatMoney(rule.value) : `${formatBps(rule.value)} of salary` };
    }),
  };
}

/**
 * FR-31: an admin sends a test salary to a verified user. The pay-in goes
 * through the signed webhook path (simulatePayIn), then the split runs exactly
 * as it does after a real webhook. Every attempt that gets past the checks is
 * recorded, including ones that fail, and written to the audit log.
 */
export async function runAdminPayIn(input: { adminId: string; userId: string; amountMinor: number }): Promise<{ runId: string }> {
  // Checked here as well as in the action, so no caller can skip it.
  const [admin] = await db().select().from(profiles).where(eq(profiles.id, input.adminId));
  if (admin?.role !== "admin") throw new UserError("Only admins can send a test pay-in.");
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0 || input.amountMinor > MAX_AMOUNT_MINOR) {
    throw new UserError("Enter a salary amount, e.g. 600000");
  }
  const { user, account } = await loadCustomer(input.userId);
  const eligibility = payInEligibility(user, account);
  if (!eligibility.eligible) throw new UserError(`This user cannot receive a pay-in: ${eligibility.reason.toLowerCase()}.`);

  const reference = `sim_${newReference("ps")}`;
  let payInId: string | null = null;
  let executionId: string | null = null;
  let result: "split" | "no_split" | "failed";
  let message: string | null = null;
  try {
    ({ payInId } = await simulatePayIn(input.userId, input.amountMinor, { reference, senderName: ADMIN_SENDER }));
    if (!payInId) {
      result = "failed";
      message = "The signed event was not matched to the user's salary account.";
    } else {
      const split = await runSplit({ payInId, trigger: "auto" });
      if (split.ok) {
        result = "split";
        executionId = split.executionId;
      } else {
        result = "no_split";
        message = BLOCKER_TEXT[split.blocker];
      }
    }
  } catch (error) {
    result = "failed";
    message = error instanceof UserError ? error.message : "Something went wrong while processing the pay-in. The scheduler retries any split that did not run.";
    log("error", "admin.payin_failed", { reference, error: error instanceof Error ? error.message : String(error) });
  }

  const [run] = await db()
    .insert(adminPayInRuns)
    .values({ adminId: input.adminId, userId: input.userId, amountMinor: input.amountMinor, providerReference: reference, payInId, executionId, result, message })
    .returning({ id: adminPayInRuns.id });
  await audit(db(), {
    userId: input.adminId,
    action: "admin.payin_run",
    entityId: run.id,
    metadata: { targetUserId: input.userId, amountMinor: input.amountMinor, providerReference: reference, result, executionId },
  });
  return { runId: run.id };
}

/* ---------- Read models for the admin console ---------- */

const customers = eq(profiles.role, "customer");
const verified = eq(profiles.kycStatus, "approved");
const PENDING_KYC = ["in_progress", "pending_review", "action_required"] as const;

export async function getAdminOverview() {
  const [[users], [salary]] = await Promise.all([
    db()
      .select({
        total: count(),
        verified: sql<number>`count(*) filter (where ${verified})`.mapWith(Number),
        pending: sql<number>`count(*) filter (where ${inArray(profiles.kycStatus, [...PENDING_KYC])})`.mapWith(Number),
      })
      .from(profiles)
      .where(customers),
    db()
      .select({ totalMinor: sum(payIns.amountMinor).mapWith(Number), payers: sql<number>`count(distinct ${payIns.userId})`.mapWith(Number) })
      .from(payIns),
  ]);
  return {
    totalUsers: users.total,
    verifiedUsers: users.verified,
    unverifiedUsers: users.total - users.verified,
    pendingUsers: users.pending,
    confirmedSalaryMinor: salary.totalMinor ?? 0,
    paidUsers: salary.payers,
  };
}

export type UserFilter = "all" | "verified" | "unverified";
export const ADMIN_PAGE_SIZE = 10;

export async function getAdminUsers(filters: { q?: string; status?: UserFilter }, page = 1, pageSize = ADMIN_PAGE_SIZE) {
  const conditions: (SQL | undefined)[] = [customers];
  if (filters.status === "verified") conditions.push(verified);
  if (filters.status === "unverified") conditions.push(sql`${profiles.kycStatus} <> 'approved'`);
  const q = filters.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
    conditions.push(or(ilike(profiles.email, like), ilike(profiles.firstName, like), ilike(profiles.lastName, like), ilike(sql`${profiles.firstName} || ' ' || ${profiles.lastName}`, like)));
  }
  const where = and(...conditions);

  const paid = db()
    .select({ userId: payIns.userId, totalMinor: sum(payIns.amountMinor).mapWith(Number).as("total_minor"), lastMinor: sql<number>`(array_agg(${payIns.amountMinor} order by ${payIns.receivedAt} desc))[1]`.mapWith(Number).as("last_minor") })
    .from(payIns)
    .groupBy(payIns.userId)
    .as("paid");

  const [rows, [{ total }]] = await Promise.all([
    db()
      .select({ user: profiles, account: collectionAccounts, totalPaidMinor: paid.totalMinor, lastPaidMinor: paid.lastMinor })
      .from(profiles)
      .leftJoin(collectionAccounts, eq(collectionAccounts.userId, profiles.id))
      .leftJoin(paid, eq(paid.userId, profiles.id))
      .where(where)
      .orderBy(desc(profiles.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db().select({ total: count() }).from(profiles).where(where),
  ]);
  return {
    total,
    rows: rows.map((row) => ({ ...row, totalPaidMinor: row.totalPaidMinor ?? 0, lastPaidMinor: row.lastPaidMinor ?? null, eligibility: payInEligibility(row.user, row.account) })),
  };
}

export async function getAdminUser(userId: string) {
  const [row] = await db()
    .select({ user: profiles, account: collectionAccounts })
    .from(profiles)
    .leftJoin(collectionAccounts, eq(collectionAccounts.userId, profiles.id))
    .where(and(eq(profiles.id, userId), customers));
  if (!row) return null;
  return { ...row, eligibility: payInEligibility(row.user, row.account) };
}

export type SalaryFilters = { q?: string; split?: "split" | "unsplit"; source?: "admin" | "provider"; from?: string; to?: string };

/** FR-30: every confirmed salary payment on the platform, newest first. */
export async function getSalaryPayments(filters: SalaryFilters, page = 1, pageSize = ADMIN_PAGE_SIZE) {
  const conditions: (SQL | undefined)[] = [];
  const q = filters.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
    conditions.push(or(ilike(payIns.providerReference, like), ilike(profiles.email, like), ilike(sql`${profiles.firstName} || ' ' || ${profiles.lastName}`, like)));
  }
  if (filters.split === "split") conditions.push(sql`${splitExecutions.id} is not null`);
  if (filters.split === "unsplit") conditions.push(sql`${splitExecutions.id} is null`);
  if (filters.source === "admin") conditions.push(eq(payIns.senderName, ADMIN_SENDER));
  if (filters.source === "provider") conditions.push(sql`${payIns.senderName} is distinct from ${ADMIN_SENDER}`);
  const from = parseDay(filters.from);
  const to = parseDay(filters.to);
  if (from) conditions.push(gte(payIns.receivedAt, from));
  if (to) conditions.push(lt(payIns.receivedAt, new Date(to.getTime() + 86_400_000)));
  const where = and(...conditions);

  const base = () => db().select().from(payIns).innerJoin(profiles, eq(profiles.id, payIns.userId)).leftJoin(splitExecutions, eq(splitExecutions.payInId, payIns.id));
  const [rows, [{ total, totalMinor }]] = await Promise.all([
    base().where(where).orderBy(desc(payIns.receivedAt)).limit(pageSize).offset((page - 1) * pageSize),
    db()
      .select({ total: count(), totalMinor: sum(payIns.amountMinor).mapWith(Number) })
      .from(payIns)
      .innerJoin(profiles, eq(profiles.id, payIns.userId))
      .leftJoin(splitExecutions, eq(splitExecutions.payInId, payIns.id))
      .where(where),
  ]);
  return { total, totalMinor: totalMinor ?? 0, rows: rows.map((r) => ({ payIn: r.pay_ins, user: r.profiles, execution: r.split_executions })) };
}

/** Dates from <input type="date">, taken as Lagos days (UTC+1, no DST). */
function parseDay(value?: string): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00+01:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

const runAdmin = alias(profiles, "run_admin");

/** FR-32: the history of admin test pay-ins. */
export async function getAdminRuns(filters: { userId?: string }, page = 1, pageSize = ADMIN_PAGE_SIZE) {
  const where = filters.userId ? eq(adminPayInRuns.userId, filters.userId) : undefined;
  const [rows, [{ total }]] = await Promise.all([
    db()
      .select({ run: adminPayInRuns, user: profiles, admin: runAdmin, executionStatus: splitExecutions.status })
      .from(adminPayInRuns)
      .innerJoin(profiles, eq(profiles.id, adminPayInRuns.userId))
      .innerJoin(runAdmin, eq(runAdmin.id, adminPayInRuns.adminId))
      .leftJoin(splitExecutions, eq(splitExecutions.id, adminPayInRuns.executionId))
      .where(where)
      .orderBy(desc(adminPayInRuns.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db().select({ total: count() }).from(adminPayInRuns).where(where),
  ]);
  return { total, rows };
}

export async function getAdminRun(id: string) {
  const [row] = await db()
    .select({ run: adminPayInRuns, user: profiles, admin: runAdmin })
    .from(adminPayInRuns)
    .innerJoin(profiles, eq(profiles.id, adminPayInRuns.userId))
    .innerJoin(runAdmin, eq(runAdmin.id, adminPayInRuns.adminId))
    .where(eq(adminPayInRuns.id, id));
  return row ?? null;
}
