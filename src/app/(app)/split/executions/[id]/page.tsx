import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { describeRule } from "@/components/rule-summary";
import { PageHeader, Panel, Section, Sheet, Stat, StatusBadge } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getExecution } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Split details" };

const SKIP_REASONS: Record<string, string> = { insufficient_funds: "Skipped — Insufficient Funds", zero_amount: "Skipped — amount rounds to zero" };

export default async function ExecutionPage({ params }: PageProps<"/split/executions/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const execution = /^[0-9a-f-]{36}$/.test(id) ? await getExecution(user.id, id) : null;
  if (!execution) notFound();

  const succeeded = execution.items.filter((i) => i.status === "success");
  const sum = (type: string) => succeeded.filter((i) => i.destinationType === type).reduce((total, i) => total + i.allocatedMinor, 0);
  const pending = execution.items.filter((i) => i.status === "pending" || i.status === "retrying").reduce((total, i) => total + i.allocatedMinor, 0);

  return (
    <>
      <PageHeader
        title={`Split of ${formatMoney(execution.salaryMinor)}`}
        crumbs={[["Dashboard", "/dashboard"], ["Split Rules", "/split"], ["Split details"]]}
        description={`${execution.trigger === "auto" ? "Ran automatically" : "Run manually"} on ${formatDateTime(execution.createdAt)} · Reference ${execution.reference}`}
        actions={<StatusBadge status={execution.status} />}
      />

      <Panel>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Salary used" value={formatMoney(execution.salaryMinor)} />
        <Stat label="To wallets" value={formatMoney(sum("wallet"))} />
        <Stat label="To beneficiaries" value={formatMoney(sum("beneficiary"))} hint={pending > 0 ? `${formatMoney(pending)} more awaiting confirmation` : undefined} />
        <Stat label="Remaining salary" value={formatMoney(execution.salaryMinor - sum("wallet") - sum("beneficiary") - pending)} hint="Stays in your salary account" />
      </div>

      <Section title="Outcome of each rule">
      <Sheet className="overflow-x-auto">
        <table className="table">
          <caption className="sr-only">Outcome of each rule</caption>
          <thead>
            <tr><th scope="col">Priority</th><th scope="col">Rule</th><th scope="col" className="text-right">Requested</th><th scope="col" className="text-right">Actual</th><th scope="col">Status</th></tr>
          </thead>
          <tbody>
            {execution.items.map((item) => (
              <tr key={item.id}>
                <td className="tabular-nums">{item.priority}</td>
                <td>
                  {item.ruleName}
                  <p className="text-xs text-muted">{describeRule(item)} to {item.destinationName} ({item.destinationType})</p>
                </td>
                <td className="text-right tabular-nums">{formatMoney(item.requestedMinor)}</td>
                <td className="text-right tabular-nums">{formatMoney(item.status === "success" ? item.allocatedMinor : 0)}</td>
                <td>
                  <StatusBadge status={item.status} />
                  {item.outcome === "skipped" && (
                    <p className="mt-1 text-xs text-muted">
                      {SKIP_REASONS[item.skipReason ?? ""] ?? "Skipped"}: requested {formatMoney(item.requestedMinor)}, {formatMoney(item.availableBeforeMinor)} available
                    </p>
                  )}
                  {item.failureReason && item.status !== "success" && <p className="mt-1 text-xs text-muted">{item.failureReason}</p>}
                  {item.transactionId && (
                    <p className="mt-1 text-xs"><Link className="link" href={`/transactions?view=${item.transactionId}`}>View transaction</Link></p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Sheet>
      </Section>
      </Panel>
    </>
  );
}
