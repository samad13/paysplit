import { randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "./db";
import { ledgerAccounts, ledgerEntries, profiles } from "./db/schema";

/**
 * Double-entry ledger.
 *
 * Every movement is a journal: two or more entries whose debits equal their
 * credits. Entries are never updated or deleted; a correction is a new
 * journal. Balances are never stored, they are summed from entries.
 *
 * User-facing accounts (salary, wallet, transfer_clearing) are liabilities:
 * money PaySplit holds for the user, so a CREDIT increases them. The single
 * `provider_float` account is the matching asset (cash at the payment
 * provider), so a DEBIT increases it. At all times:
 *   float balance == sum of every user-facing balance.
 */

type AccountKind = (typeof ledgerAccounts.$inferSelect)["kind"];
export type JournalLine = { accountId: string; direction: "debit" | "credit"; amountMinor: number };

/**
 * Serialises money movements per user. Every function that reads a balance
 * and then spends it must hold this lock for the whole transaction.
 */
export async function lockUser(tx: Db, userId: string) {
  const [row] = await tx.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, userId)).for("update");
  if (!row) throw new Error("User not found");
}

export async function accountFor(
  tx: Db,
  key: { kind: "provider_float" } | { kind: "salary" | "transfer_clearing"; userId: string } | { kind: "wallet"; userId: string; walletId: string },
): Promise<string> {
  const where =
    key.kind === "provider_float"
      ? eq(ledgerAccounts.kind, "provider_float")
      : key.kind === "wallet"
        ? and(eq(ledgerAccounts.kind, "wallet"), eq(ledgerAccounts.walletId, key.walletId))
        : and(eq(ledgerAccounts.kind, key.kind), eq(ledgerAccounts.userId, key.userId), isNull(ledgerAccounts.walletId));

  const find = () => tx.select({ id: ledgerAccounts.id }).from(ledgerAccounts).where(where).limit(1);
  const [existing] = await find();
  if (existing) return existing.id;

  await tx
    .insert(ledgerAccounts)
    .values({
      kind: key.kind as AccountKind,
      userId: "userId" in key ? key.userId : null,
      walletId: "walletId" in key ? key.walletId : null,
    })
    .onConflictDoNothing();
  const [created] = await find();
  return created.id;
}

/** Append one balanced journal. Throws rather than record an unbalanced one. */
export async function postJournal(tx: Db, input: { transactionId: string; memo: string; lines: JournalLine[] }) {
  let debits = 0;
  let credits = 0;
  for (const line of input.lines) {
    if (!Number.isSafeInteger(line.amountMinor) || line.amountMinor <= 0) {
      throw new Error("Ledger amounts must be positive integers");
    }
    if (line.direction === "debit") debits += line.amountMinor;
    else credits += line.amountMinor;
  }
  if (input.lines.length < 2 || debits !== credits) {
    throw new Error(`Unbalanced journal: debits ${debits} != credits ${credits}`);
  }

  const journalId = randomUUID();
  await tx.insert(ledgerEntries).values(
    input.lines.map((line) => ({ journalId, transactionId: input.transactionId, memo: input.memo, ...line })),
  );
  return journalId;
}

/** Convenience for the common two-line journal. */
export function move(tx: Db, input: { transactionId: string; memo: string; from: string; to: string; amountMinor: number }) {
  return postJournal(tx, {
    transactionId: input.transactionId,
    memo: input.memo,
    lines: [
      { accountId: input.from, direction: "debit", amountMinor: input.amountMinor },
      { accountId: input.to, direction: "credit", amountMinor: input.amountMinor },
    ],
  });
}

const signedSum = sql<number>`coalesce(sum(case when ${ledgerEntries.direction} = 'credit' then ${ledgerEntries.amountMinor} else -${ledgerEntries.amountMinor} end), 0)`.mapWith(Number);

/** Balance of a user-facing (liability) account: credits minus debits. */
export async function balanceOf(tx: Db, accountId: string): Promise<number> {
  const [row] = await tx.select({ balance: signedSum }).from(ledgerEntries).where(eq(ledgerEntries.accountId, accountId));
  return row.balance;
}

export type UserBalances = { salaryMinor: number; inFlightMinor: number; wallets: Record<string, number> };

export async function userBalances(tx: Db, userId: string): Promise<UserBalances> {
  const rows = await tx
    .select({ kind: ledgerAccounts.kind, walletId: ledgerAccounts.walletId, balance: signedSum })
    .from(ledgerAccounts)
    .leftJoin(ledgerEntries, eq(ledgerEntries.accountId, ledgerAccounts.id))
    .where(eq(ledgerAccounts.userId, userId))
    .groupBy(ledgerAccounts.id);

  const result: UserBalances = { salaryMinor: 0, inFlightMinor: 0, wallets: {} };
  for (const row of rows) {
    if (row.kind === "salary") result.salaryMinor = row.balance;
    else if (row.kind === "transfer_clearing") result.inFlightMinor = row.balance;
    else if (row.kind === "wallet" && row.walletId) result.wallets[row.walletId] = row.balance;
  }
  return result;
}

/**
 * Integrity check used by the health endpoint and tests: every journal
 * balances, and the float equals everything owed to users.
 */
export async function ledgerIntegrity(tx: Db) {
  const unbalanced = await tx
    .select({ journalId: ledgerEntries.journalId })
    .from(ledgerEntries)
    .groupBy(ledgerEntries.journalId)
    .having(sql`${signedSum} <> 0`);

  const [totals] = await tx
    .select({
      float: sql<number>`coalesce(-sum(case when ${ledgerAccounts.kind} = 'provider_float' then (case when ${ledgerEntries.direction} = 'credit' then ${ledgerEntries.amountMinor} else -${ledgerEntries.amountMinor} end) else 0 end), 0)`.mapWith(Number),
      owed: sql<number>`coalesce(sum(case when ${ledgerAccounts.kind} <> 'provider_float' then (case when ${ledgerEntries.direction} = 'credit' then ${ledgerEntries.amountMinor} else -${ledgerEntries.amountMinor} end) else 0 end), 0)`.mapWith(Number),
    })
    .from(ledgerEntries)
    .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, ledgerEntries.accountId));

  return {
    unbalancedJournals: unbalanced.length,
    floatMinor: totals.float,
    owedToUsersMinor: totals.owed,
    ok: unbalanced.length === 0 && totals.float === totals.owed,
  };
}
