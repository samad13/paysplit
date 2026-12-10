import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fullName, RunResultBadge } from "@/components/admin-ui";
import { describeRule } from "@/components/rule-summary";
import { formatTableDate } from "@/components/transaction-table";
import { DetailList, EmptyState, MetricCard, Notice, PageHeader, Panel, Section, Sheet, StatusBadge } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { getAdminRun } from "@/server/admin";
import { getExecution } from "@/server/queries";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Pay-in run" };

const SKIP_TEXT: Record<string, string> = { insufficient_funds: "Not enough left after higher-priority rules", zero_amount: "Works out to ₦0" };

/** FR-31/32: one admin test pay-in and the split it triggered, rule by rule. */
export default async function AdminRunPage({ params }: PageProps<"/admin/payins/[id]">) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await getAdminRun(id);
  if (!data) notFound();
  const { run, user, admin } = data;
  const execution = run.executionId ? await getExecution(run.userId, run.executionId) : null;

  const allocated = execution?.items.filter((i) => i.outcome === "allocated") ?? [];
  const sum = (type: "wallet" | "beneficiary") => allocated.filter((i) => i.destinationType === type).reduce((total, i) => total + i.allocatedMinor, 0);
  const remainder = execution ? execution.salaryMinor - sum("wallet") - sum("beneficiary") : run.amountMinor;

  return (
    <>
      <PageHeader
        title="Pay-in Run"
        crumbs={[["Dashboard", "/admin"], ["Pay-in Runs", "/admin/payins"], [formatTableDate(run.createdAt)]]}
        actions={
          <>
            <Link href={`/admin/users/${user.id}?tab=split`} className="btn btn-secondary">View user</Link>
            <Link href={`/admin/payins/new?user=${user.id}`} className="btn btn-primary">Send another</Link>
          </>
        }
      />

      <div className="mb-4">
        {run.result === "split" && <Notice tone="good" title="Salary received and split">The signed pay-in was accepted by the webhook handler and the user&apos;s rules ran on it.</Notice>}
        {run.result === "no_split" && <Notice title="Salary received, no split ran">{run.message}</Notice>}
        {run.result === "failed" && <Notice tone="bad" title="The run did not complete">{run.message}</Notice>}
      </div>

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard title="Salary Sent" value={formatMoney(run.amountMinor, { trim: true })} footer={<span>to {fullName(user)}</span>} />
        <MetricCard title="To Wallets" value={formatMoney(sum("wallet"), { trim: true })} footer={<span>{allocated.filter((i) => i.destinationType === "wallet").length} rules</span>} />
        <MetricCard title="To Beneficiaries" value={formatMoney(sum("beneficiary"), { trim: true })} footer={<span>{allocated.filter((i) => i.destinationType === "beneficiary").length} transfers</span>} />
        <MetricCard title="Left in Salary Account" value={formatMoney(remainder, { trim: true })} footer={<span>Never moved by a split</span>} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,24rem)_1fr]">
        <Panel>
          <Section title="Run Record">
            <Sheet className="px-4">
              <DetailList
                items={[
                  ["Result", <RunResultBadge key="r" result={run.result} />],
                  ["User", <Link key="u" className="link" href={`/admin/users/${user.id}`}>{user.email}</Link>],
                  ["Amount", formatMoney(run.amountMinor)],
                  ["Sent by", `${fullName(admin)} (${admin.email})`],
                  ["Time", formatTableDate(run.createdAt)],
                  ["Provider reference", <span key="p" className="font-mono text-xs">{run.providerReference}</span>],
                  ["Split reference", execution ? <span key="e" className="font-mono text-xs uppercase">{execution.reference}</span> : "—"],
                  ["Split status", execution ? <StatusBadge key="s" status={execution.status} /> : "—"],
                ]}
              />
            </Sheet>
          </Section>
        </Panel>

        <Panel>
          <Section title="Split Breakdown" tools={<span className="text-xs text-muted">In the order the rules ran</span>}>
            <Sheet>
              {!execution ? (
                <EmptyState title="No split for this pay-in">{run.message ?? "Nothing was allocated."}</EmptyState>
              ) : (
                <div className="overflow-x-auto">
                  <table className="table min-w-[720px]">
                    <caption className="sr-only">What each rule did with this salary</caption>
                    <thead>
                      <tr><th scope="col">Priority</th><th scope="col">Rule</th><th scope="col">Destination</th><th scope="col">Requested</th><th scope="col">Allocated</th><th scope="col">Status</th></tr>
                    </thead>
                    <tbody>
                      {execution.items.map((item) => (
                        <tr key={item.id}>
                          <td>{item.priority}</td>
                          <td><span className="block">{item.ruleName}</span><span className="block text-xs text-muted">{describeRule(item)}</span></td>
                          <td>{item.destinationName} <span className="text-xs text-muted">({item.destinationType})</span></td>
                          <td className="tabular-nums">{formatMoney(item.requestedMinor)}</td>
                          <td className="tabular-nums">{formatMoney(item.allocatedMinor)}</td>
                          <td>
                            <StatusBadge status={item.status} />
                            {item.outcome === "skipped" && <span className="mt-1 block text-xs text-muted">{SKIP_TEXT[item.skipReason ?? ""] ?? item.skipReason}</span>}
                            {item.failureReason && <span className="mt-1 block text-xs text-bad">{item.failureReason}</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Sheet>
          </Section>
        </Panel>
      </div>
    </>
  );
}
