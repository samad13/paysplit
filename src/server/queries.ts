import { and, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { todayInLagos } from "@/lib/dates";
import { db } from "./db";
import {
  auditLogs,
  beneficiaries,
  collectionAccounts,
  kycVerifications,
  notifications,
  splitExecutionItems,
  splitExecutions,
  splitRules,
  transactions,
  wallets,
  type TransactionStatus,
  type TransactionType,
} from "./db/schema";
import { userBalances } from "./ledger";
import { unsplitPayIns } from "./split/execute";

/**
 * Read models for the pages. Every query is scoped by `userId`, which always
 * comes from the verified session, never from the request.
 */

const liveRule = (userId: string) => and(eq(splitRules.userId, userId), isNull(splitRules.deletedAt));

export async function getWallets(userId: string) {
  const [rows, balances, rules] = await Promise.all([
    db().select().from(wallets).where(and(eq(wallets.userId, userId), isNull(wallets.archivedAt))).orderBy(wallets.createdAt),
    userBalances(db(), userId),
    db().select().from(splitRules).where(liveRule(userId)),
  ]);
  return rows.map((wallet) => ({
    ...wallet,
    balanceMinor: balances.wallets[wallet.id] ?? 0,
    rule: rules.find((r) => r.walletId === wallet.id) ?? null,
  }));
}

export async function getBeneficiaries(userId: string) {
  const [rows, rules] = await Promise.all([
    db().select().from(beneficiaries).where(and(eq(beneficiaries.userId, userId), isNull(beneficiaries.archivedAt))).orderBy(beneficiaries.createdAt),
    db().select().from(splitRules).where(liveRule(userId)),
  ]);
  return rows.map((b) => ({ ...b, rule: rules.find((r) => r.beneficiaryId === b.id) ?? null }));
}

export async function getRules(userId: string) {
  return db()
    .select({
      rule: splitRules,
      walletName: wallets.name,
      walletCategory: wallets.category,
      walletArchived: wallets.archivedAt,
      beneficiaryName: beneficiaries.name,
      beneficiaryCategory: beneficiaries.category,
      beneficiaryArchived: beneficiaries.archivedAt,
    })
    .from(splitRules)
    .leftJoin(wallets, eq(wallets.id, splitRules.walletId))
    .leftJoin(beneficiaries, eq(beneficiaries.id, splitRules.beneficiaryId))
    .where(liveRule(userId))
    .orderBy(splitRules.priority, splitRules.createdAt)
    .then((rows) =>
      rows.map((r) => ({
        ...r.rule,
        destinationName: r.walletName ?? r.beneficiaryName ?? "Removed",
        destinationCategory: r.walletCategory ?? r.beneficiaryCategory ?? null,
        destinationArchived: Boolean(r.walletArchived ?? r.beneficiaryArchived),
      })),
    );
}

export async function getRule(userId: string, id: string) {
  const [rule] = await db().select().from(splitRules).where(and(liveRule(userId), eq(splitRules.id, id)));
  return rule ?? null;
}

/** Totals per execution, derived from its items and their transactions. */
export async function getExecutions(userId: string, limit = 20) {
  const executions = await db().select().from(splitExecutions).where(eq(splitExecutions.userId, userId)).orderBy(desc(splitExecutions.createdAt)).limit(limit);
  if (executions.length === 0) return [];
  const items = await db()
    .select({ executionId: splitExecutionItems.executionId, destinationType: splitExecutionItems.destinationType, allocatedMinor: splitExecutionItems.allocatedMinor, status: transactions.status })
    .from(splitExecutionItems)
    .leftJoin(transactions, eq(transactions.id, splitExecutionItems.transactionId))
    .where(inArray(splitExecutionItems.executionId, executions.map((e) => e.id)));

  return executions.map((execution) => {
    const succeeded = items.filter((i) => i.executionId === execution.id && i.status === "success");
    const sum = (type: "wallet" | "beneficiary") => succeeded.filter((i) => i.destinationType === type).reduce((total, i) => total + i.allocatedMinor, 0);
    const toWalletsMinor = sum("wallet");
    const toBeneficiariesMinor = sum("beneficiary");
    // Funds held for an unconfirmed payout are neither "sent" nor "remaining".
    const heldMinor = items
      .filter((i) => i.executionId === execution.id && (i.status === "pending" || i.status === "retrying"))
      .reduce((total, i) => total + i.allocatedMinor, 0);
    return { ...execution, toWalletsMinor, toBeneficiariesMinor, remainingMinor: execution.salaryMinor - toWalletsMinor - toBeneficiariesMinor - heldMinor };
  });
}

export async function getExecution(userId: string, id: string) {
  const [execution] = await db().select().from(splitExecutions).where(and(eq(splitExecutions.id, id), eq(splitExecutions.userId, userId)));
  if (!execution) return null;
  const items = await db()
    .select({ item: splitExecutionItems, transactionStatus: transactions.status, transactionReference: transactions.reference, failureReason: transactions.failureReason })
    .from(splitExecutionItems)
    .leftJoin(transactions, eq(transactions.id, splitExecutionItems.transactionId))
    .where(eq(splitExecutionItems.executionId, id))
    .orderBy(splitExecutionItems.priority);
  return {
    ...execution,
    items: items.map((row) => ({
      ...row.item,
      status: row.item.outcome === "skipped" ? "skipped" : (row.transactionStatus ?? "pending"),
      transactionReference: row.transactionReference,
      failureReason: row.failureReason,
    })),
  };
}

export type TransactionFilters = {
  type?: TransactionType;
  status?: TransactionStatus;
  walletId?: string;
  beneficiaryId?: string;
  executionId?: string;
  /** Only rows that touch a wallet, or only rows that touch a beneficiary. */
  scope?: "wallets" | "beneficiaries";
  search?: string;
  from?: Date;
  /** Exclusive upper bound. */
  to?: Date;
};

function transactionWhere(userId: string, f: TransactionFilters): SQL {
  const search = f.search?.trim().replace(/[%_\\]/g, "\\$&");
  return and(
    eq(transactions.userId, userId),
    f.type && eq(transactions.type, f.type),
    f.status && eq(transactions.status, f.status),
    f.walletId ? eq(transactions.walletId, f.walletId) : undefined,
    f.beneficiaryId ? eq(transactions.beneficiaryId, f.beneficiaryId) : undefined,
    f.executionId ? eq(transactions.executionId, f.executionId) : undefined,
    f.scope === "wallets" ? isNotNull(transactions.walletId) : f.scope === "beneficiaries" ? isNotNull(transactions.beneficiaryId) : undefined,
    f.from && gte(transactions.createdAt, f.from),
    f.to && lt(transactions.createdAt, f.to),
    search ? or(ilike(transactions.description, `%${search}%`), ilike(transactions.reference, `%${search}%`), ilike(transactions.destinationLabel, `%${search}%`)) : undefined,
  )!;
}

export const PAGE_SIZE = 15;

export async function getTransactions(userId: string, filters: TransactionFilters = {}, page = 1, pageSize = PAGE_SIZE) {
  const where = transactionWhere(userId, filters);
  const [rows, [{ total }]] = await Promise.all([
    db().select().from(transactions).where(where).orderBy(desc(transactions.createdAt), desc(transactions.id)).limit(pageSize).offset((page - 1) * pageSize),
    db().select({ total: count() }).from(transactions).where(where),
  ]);
  return { rows, total, pages: Math.max(1, Math.ceil(total / pageSize)) };
}

/** Everything in a period, oldest first, for statements. Capped to keep exports bounded. */
export function getStatementRows(userId: string, from: Date, to: Date) {
  return db().select().from(transactions).where(transactionWhere(userId, { from, to })).orderBy(transactions.createdAt).limit(5000);
}

export async function getTransaction(userId: string, id: string) {
  const [txn] = await db().select().from(transactions).where(and(eq(transactions.id, id), eq(transactions.userId, userId)));
  return txn ?? null;
}

export async function getCollectionAccount(userId: string) {
  const [account] = await db().select().from(collectionAccounts).where(eq(collectionAccounts.userId, userId));
  return account ?? null;
}

export async function getLatestKycAttempt(userId: string) {
  const [attempt] = await db().select().from(kycVerifications).where(eq(kycVerifications.userId, userId)).orderBy(desc(kycVerifications.createdAt)).limit(1);
  return attempt ?? null;
}

export async function getNotifications(userId: string, limit = 50) {
  return db().select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(limit);
}

/** The newest notification the user has not read or dismissed yet. */
export async function getLatestUnreadNotification(userId: string) {
  const [row] = await db()
    .select()
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
    .orderBy(desc(notifications.createdAt))
    .limit(1);
  return row ?? null;
}

export async function getUnreadCount(userId: string) {
  const [row] = await db().select({ total: count() }).from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return row.total;
}

/** Category of every wallet and beneficiary the user ever had, by id, for labelling history rows. */
export async function getCategoryMap(userId: string): Promise<Record<string, string>> {
  const [w, b] = await Promise.all([
    db().select({ id: wallets.id, category: wallets.category }).from(wallets).where(eq(wallets.userId, userId)),
    db().select({ id: beneficiaries.id, category: beneficiaries.category }).from(beneficiaries).where(eq(beneficiaries.userId, userId)),
  ]);
  return Object.fromEntries([...w, ...b].map((row) => [row.id, row.category]));
}

/** Money moved to each destination this calendar month (Lagos), successful only, by wallet or beneficiary id. */
export async function getAllocatedThisMonth(userId: string): Promise<Record<string, number>> {
  const today = todayInLagos();
  const monthStart = new Date(Date.UTC(today.year, today.month - 1, 1, -1));
  const rows = await db()
    .select({ walletId: transactions.walletId, beneficiaryId: transactions.beneficiaryId, total: sql<number>`coalesce(sum(${transactions.amountMinor}), 0)`.mapWith(Number) })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.status, "success"),
        inArray(transactions.type, ["wallet_allocation", "beneficiary_transfer"]),
        gte(transactions.createdAt, monthStart),
      ),
    )
    .groupBy(transactions.walletId, transactions.beneficiaryId);
  return Object.fromEntries(rows.map((r) => [r.walletId ?? r.beneficiaryId ?? "", r.total]));
}

export type MonthFlow ={ month: string; salaryMinor: number; toWalletsMinor: number; toBeneficiariesMinor: number };

/**
 * Successful money movements per calendar month in Lagos, oldest first, for
 * the last `months` months including this one. Months with no activity are zero.
 */
export async function getMonthlyFlow(userId: string, months = 9): Promise<MonthFlow[]> {
  const today = todayInLagos();
  const keys = Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(today.year, today.month - 1 - (months - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
  const [firstYear, firstMonth] = keys[0].split("-").map(Number);
  const start = new Date(Date.UTC(firstYear, firstMonth - 1, 1, -1)); // Lagos midnight
  const sumOf = (type: TransactionType) => sql<number>`coalesce(sum(case when ${transactions.type} = ${type} then ${transactions.amountMinor} else 0 end), 0)`.mapWith(Number);
  const monthKey = sql<string>`to_char(${transactions.createdAt} at time zone 'Africa/Lagos', 'YYYY-MM')`;

  const rows = await db()
    .select({ month: monthKey, salaryMinor: sumOf("salary_in"), toWalletsMinor: sumOf("wallet_allocation"), toBeneficiariesMinor: sumOf("beneficiary_transfer") })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), eq(transactions.status, "success"), gte(transactions.createdAt, start)))
    .groupBy(monthKey);

  return keys.map((month) => rows.find((r) => r.month === month) ?? { month, salaryMinor: 0, toWalletsMinor: 0, toBeneficiariesMinor: 0 });
}

export async function getDashboard(userId: string) {
  const today = todayInLagos();
  // Midnight in Lagos (UTC+1, no DST) on the first of this month.
  const monthStart = new Date(Date.UTC(today.year, today.month - 1, 1, -1));
  const sumWhere = (type: TransactionType) =>
    sql<number>`coalesce(sum(case when ${transactions.type} = ${type} and ${transactions.status} = 'success' then ${transactions.amountMinor} else 0 end), 0)`.mapWith(Number);

  const [balances, account, walletList, recent, executions, unsplit, [month], [counts]] = await Promise.all([
    userBalances(db(), userId),
    getCollectionAccount(userId),
    getWallets(userId),
    getTransactions(userId, {}, 1, 6),
    getExecutions(userId, 5),
    unsplitPayIns(db(), userId),
    db()
      .select({ salaryMinor: sumWhere("salary_in"), toWalletsMinor: sumWhere("wallet_allocation"), toBeneficiariesMinor: sumWhere("beneficiary_transfer") })
      .from(transactions)
      .where(and(eq(transactions.userId, userId), gte(transactions.createdAt, monthStart))),
    db()
      .select({
        beneficiaries: sql<number>`(select count(*) from ${beneficiaries} where ${beneficiaries.userId} = ${userId} and ${beneficiaries.archivedAt} is null)`.mapWith(Number),
        activeRules: sql<number>`(select count(*) from ${splitRules} where ${splitRules.userId} = ${userId} and ${splitRules.deletedAt} is null and ${splitRules.status} = 'active')`.mapWith(Number),
        rules: sql<number>`(select count(*) from ${splitRules} where ${splitRules.userId} = ${userId} and ${splitRules.deletedAt} is null)`.mapWith(Number),
      })
      .from(sql`(select 1) as one`),
  ]);

  return {
    balances,
    totalWalletMinor: walletList.reduce((sum, w) => sum + w.balanceMinor, 0),
    account,
    wallets: walletList,
    recentTransactions: recent.rows,
    executions,
    unsplit,
    month,
    counts,
  };
}

/**
 * When the user's password last changed: the latest change in the audit log
 * (a reset or a change in Settings), or the day the account was created.
 */
export async function getPasswordUpdatedAt(user: { id: string; createdAt: Date }): Promise<Date> {
  const [row] = await db()
    .select({ at: auditLogs.createdAt })
    .from(auditLogs)
    .where(and(eq(auditLogs.userId, user.id), inArray(auditLogs.action, ["auth.password_changed", "admin.password_changed"])))
    .orderBy(desc(auditLogs.createdAt))
    .limit(1);
  return row?.at ?? user.createdAt;
}
