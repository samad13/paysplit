import { and, eq, ne } from "drizzle-orm";
import { formatMoney } from "@/lib/money";
import { db } from "../db";
import { splitExecutionItems, splitExecutions, transactions, type ExecutionStatus } from "../db/schema";
import { notify } from "../notify";

type ItemState = { outcome: "allocated" | "skipped"; transactionStatus: string | null };

/**
 * Overall status of an execution (PRD FR-19):
 *  pending              something is still awaiting provider confirmation
 *  successful           every rule was allocated and every movement succeeded
 *  partially_completed  some succeeded, others were skipped or failed
 *  failed               nothing succeeded
 * A pending or failed transfer is never counted as a success.
 */
export function deriveExecutionStatus(items: ItemState[]): ExecutionStatus {
  const allocated = items.filter((i) => i.outcome === "allocated");
  if (allocated.some((i) => i.transactionStatus === "pending" || i.transactionStatus === "retrying")) return "pending";
  const succeeded = allocated.filter((i) => i.transactionStatus === "success").length;
  if (succeeded === 0) return "failed";
  return succeeded === items.length ? "successful" : "partially_completed";
}

/** Recompute and store an execution's status; notify once per final outcome. */
export async function refreshExecutionStatus(executionId: string): Promise<ExecutionStatus | null> {
  const items = await db()
    .select({
      outcome: splitExecutionItems.outcome,
      allocatedMinor: splitExecutionItems.allocatedMinor,
      transactionStatus: transactions.status,
    })
    .from(splitExecutionItems)
    .leftJoin(transactions, eq(transactions.id, splitExecutionItems.transactionId))
    .where(eq(splitExecutionItems.executionId, executionId));
  if (items.length === 0) return null;

  const status = deriveExecutionStatus(items);
  const [changed] = await db()
    .update(splitExecutions)
    .set({ status, completedAt: status === "pending" ? null : new Date() })
    .where(and(eq(splitExecutions.id, executionId), ne(splitExecutions.status, status)))
    .returning();

  // Notify when the status changed, or when a brand-new execution has nothing left to wait for.
  const [execution] = changed ? [changed] : await db().select().from(splitExecutions).where(eq(splitExecutions.id, executionId));
  if (execution && status !== "pending") {
    const sent = items
      .filter((i) => i.outcome === "allocated" && i.transactionStatus === "success")
      .reduce((sum, i) => sum + i.allocatedMinor, 0);
    const summary = {
      successful: `Your salary split completed. ${formatMoney(sent)} was allocated across ${items.length} rule(s).`,
      partially_completed: `Your salary split partly completed. ${formatMoney(sent)} was allocated; some rules were skipped or failed.`,
      failed: "Your salary split could not be completed. No money was allocated; it remains in your salary account.",
    }[status];
    await notify({
      userId: execution.userId,
      type: "split_completed",
      title: status === "successful" ? "Split completed" : status === "failed" ? "Split failed" : "Split partially completed",
      body: summary,
      link: `/split/executions/${execution.id}`,
      dedupeKey: `execution:${execution.id}:${status}`,
    });
  }
  return status;
}
