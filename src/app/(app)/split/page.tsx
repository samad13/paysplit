import type { Metadata } from "next";
import Link from "next/link";
import { runNow, setRuleStatus } from "@/app/actions/split";
import { ActionButton, ActionForm, FormMessage, SubmitButton } from "@/components/form";
import { describeRule } from "@/components/rule-summary";
import { EmptyState, Notice, PageHeader, StatusBadge } from "@/components/ui";
import { formatCalendarDate, formatDate, nextSalaryDate } from "@/lib/dates";
import { BPS_SCALE, formatBps, formatMoney } from "@/lib/money";
import { getExecutions, getRules } from "@/server/queries";
import { requireUser } from "@/server/session";
import { previewSplit } from "@/server/split/execute";

export const metadata: Metadata = { title: "Split" };

const FILTERS = ["all", "active", "paused", "draft"] as const;

export default async function SplitPage({ searchParams }: PageProps<"/split">) {
  const user = await requireUser();
  const query = await searchParams;
  const filter = FILTERS.find((f) => f === query.status) ?? "all";
  const [rules, executions, preview] = await Promise.all([getRules(user.id), getExecutions(user.id, 10), previewSplit(user.id)]);

  const verified = user.kycStatus === "approved";
  const shown = rules.filter((rule) => filter === "all" || rule.status === filter);
  const activePercent = rules.filter((r) => r.status === "active" && r.method === "percentage").reduce((sum, r) => sum + r.value, 0);

  return (
    <>
      <PageHeader
        title="Split"
        description={
          user.salaryDay
            ? `Next split expected around ${formatCalendarDate(nextSalaryDate(user.salaryDay))}. It runs when your salary actually arrives.`
            : "Your rules run automatically each time salary arrives in your salary account."
        }
        actions={<Link className="btn btn-primary" href="/split/rules/new">New rule</Link>}
      />

      <div className="space-y-3">
        {query.notice === "draft" && (
          <Notice title="Saved as a draft" action={<Link className="btn btn-primary btn-sm" href="/verification">Verify identity</Link>}>
            Rules can be activated once your identity is verified.
          </Notice>
        )}
        {activePercent > BPS_SCALE && (
          <Notice tone="bad" title={`Your active percentage rules add up to ${formatBps(activePercent)}`}>
            That is more than your whole salary, so the lowest-priority rules will be skipped every time. Lower a percentage or pause a rule.
          </Notice>
        )}
      </div>

      <section id="run-now" className="card mt-6 scroll-mt-6" aria-labelledby="run-heading">
        <h2 id="run-heading">Run now</h2>
        {"blocker" in preview ? (
          <p className="mt-2 text-sm text-muted">
            {preview.blocker === "kyc_required" && "Splits can run once your identity is verified."}
            {preview.blocker === "no_active_rules" && "You have salary waiting, but no active rules. Activate a rule to split it."}
            {preview.blocker === "nothing_to_split" && "There is no unallocated salary payment to split. Salary that has already been split is never split again."}
          </p>
        ) : (
          <>
            <p className="mt-2 text-sm text-muted">
              A salary payment of <strong className="text-ink">{formatMoney(preview.salaryMinor)}</strong> has not been split. This is what your active rules would do with it:
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="table">
                <caption className="sr-only">Expected allocations</caption>
                <thead>
                  <tr><th scope="col">#</th><th scope="col">Rule</th><th scope="col">Destination</th><th scope="col">Rule value</th><th scope="col" className="text-right">Will receive</th></tr>
                </thead>
                <tbody>
                  {preview.items.map((item, index) => (
                    <tr key={item.ruleId}>
                      <td>{index + 1}</td>
                      <td>{item.ruleName}</td>
                      <td>{item.destinationName}</td>
                      <td>{item.rule}</td>
                      <td className="text-right tabular-nums">
                        {item.outcome === "allocated" ? formatMoney(item.allocatedMinor) : <span className="text-amber-800">Skipped: needs {formatMoney(item.requestedMinor)}, only {formatMoney(item.availableBeforeMinor)} left</span>}
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={4} className="font-medium">Stays in your salary account</td>
                    <td className="text-right font-medium tabular-nums">{formatMoney(preview.remainderMinor)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <ActionForm action={runNow} className="mt-4 flex flex-wrap items-center gap-3">
              <input type="hidden" name="payInId" value={preview.payInId} />
              <SubmitButton>Confirm and run split</SubmitButton>
              <FormMessage />
            </ActionForm>
          </>
        )}
      </section>

      <section className="mt-8" aria-labelledby="rules-heading">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="rules-heading">Rules</h2>
          <nav aria-label="Filter rules" className="flex gap-1">
            {FILTERS.map((f) => (
              <Link key={f} href={f === "all" ? "/split" : `/split?status=${f}`} aria-current={filter === f ? "true" : undefined} className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${filter === f ? "bg-brand-700 text-white" : "bg-surface text-muted ring-1 ring-line ring-inset"}`}>
                {f}
              </Link>
            ))}
          </nav>
        </div>

        {rules.length === 0 ? (
          <EmptyState title="No rules yet" action={<Link className="btn btn-primary" href="/split/rules/new">Create your first rule</Link>}>
            A rule sends a fixed amount or a percentage of every salary to a wallet or a beneficiary.
          </EmptyState>
        ) : shown.length === 0 ? (
          <EmptyState title={`No ${filter} rules`} />
        ) : (
          <div className="card overflow-x-auto p-2">
            <table className="table">
              <caption className="sr-only">Split rules in the order they run</caption>
              <thead>
                <tr><th scope="col">Priority</th><th scope="col">Rule</th><th scope="col">Value</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {shown.map((rule) => (
                  <tr key={rule.id}>
                    <td className="tabular-nums">{rule.priority}</td>
                    <td>
                      <Link className="link" href={`/split/rules/${rule.id}`}>{rule.name}</Link>
                      <p className="text-xs text-muted">To {rule.destinationName} ({rule.destinationType})</p>
                    </td>
                    <td className="whitespace-nowrap">{describeRule(rule)}</td>
                    <td>
                      <StatusBadge status={rule.status} />
                      {rule.status === "active" && !verified && <p className="mt-1 text-xs text-amber-800">Will not run until verified</p>}
                    </td>
                    <td className="text-right">
                      {rule.status === "active" ? (
                        <ActionButton action={setRuleStatus} fields={{ id: rule.id, status: "paused" }}>Pause</ActionButton>
                      ) : (
                        <ActionButton action={setRuleStatus} fields={{ id: rule.id, status: "active" }}>{rule.status === "draft" ? "Activate" : "Resume"}</ActionButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-8" aria-labelledby="history-heading">
        <h2 id="history-heading" className="mb-3">Split history</h2>
        {executions.length === 0 ? (
          <EmptyState title="No splits have run yet">{user.salaryDay ? "Your salary is still awaited." : "When salary arrives, each split is recorded here."}</EmptyState>
        ) : (
          <div className="card overflow-x-auto p-2">
            <table className="table">
              <caption className="sr-only">Past split executions</caption>
              <thead>
                <tr><th scope="col">Date</th><th scope="col" className="text-right">Salary</th><th scope="col" className="text-right">To wallets</th><th scope="col" className="text-right">To beneficiaries</th><th scope="col" className="text-right">Remaining</th><th scope="col">Status</th></tr>
              </thead>
              <tbody>
                {executions.map((execution) => (
                  <tr key={execution.id}>
                    <td className="whitespace-nowrap">
                      <Link className="link" href={`/split/executions/${execution.id}`}>{formatDate(execution.createdAt)}</Link>
                      <p className="text-xs text-muted">{execution.trigger === "auto" ? "Automatic" : "Run now"}</p>
                    </td>
                    <td className="text-right tabular-nums">{formatMoney(execution.salaryMinor)}</td>
                    <td className="text-right tabular-nums">{formatMoney(execution.toWalletsMinor)}</td>
                    <td className="text-right tabular-nums">{formatMoney(execution.toBeneficiariesMinor)}</td>
                    <td className="text-right tabular-nums">{formatMoney(execution.remainingMinor)}</td>
                    <td><StatusBadge status={execution.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
