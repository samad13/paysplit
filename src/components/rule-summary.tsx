import Link from "next/link";
import { formatBps, formatMoney } from "@/lib/money";
import type { SplitRule } from "@/server/db/schema";
import { StatusBadge } from "./ui";

export const describeRule = (rule: Pick<SplitRule, "method" | "value">) =>
  rule.method === "fixed" ? formatMoney(rule.value) : `${formatBps(rule.value)} of salary`;

/** The "linked rule" block on wallet and beneficiary pages: view it, or create one. */
export function LinkedRule({ rule, createHref }: { rule: SplitRule | null; createHref: string }) {
  return (
    <section className="card" aria-labelledby="linked-rule">
      <h2 id="linked-rule">Split rule</h2>
      {rule ? (
        <>
          <div className="mt-3 flex items-center justify-between gap-3">
            <div>
              <p className="font-medium">{rule.name}</p>
              <p className="text-sm text-muted">
                {describeRule(rule)} · priority {rule.priority}
              </p>
            </div>
            <StatusBadge status={rule.status} />
          </div>
          <Link className="btn btn-secondary btn-sm mt-3" href={`/split/rules/${rule.id}`}>Reconfigure rule</Link>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted">No rule yet, so nothing is sent here automatically.</p>
          <Link className="btn btn-primary btn-sm mt-3" href={createHref}>Create split rule</Link>
        </>
      )}
    </section>
  );
}
