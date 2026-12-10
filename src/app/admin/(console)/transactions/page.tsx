import type { Metadata } from "next";
import Link from "next/link";
import { ExecutionStatus, UserCell } from "@/components/admin-ui";
import { formatTableDate } from "@/components/transaction-table";
import { Badge, EmptyState, PageHeader, Pagination, Panel, Section, Sheet } from "@/components/ui";
import { parseAdminQuery, withQuery } from "@/lib/filters";
import { formatMoney } from "@/lib/money";
import { ADMIN_PAGE_SIZE, ADMIN_SENDER, getSalaryPayments } from "@/server/admin";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Salary payments" };

/** FR-30: every confirmed salary payment on the platform, with filters. */
export default async function AdminSalaryPaymentsPage({ searchParams }: PageProps<"/admin/transactions">) {
  await requireAdmin();
  const query = parseAdminQuery(await searchParams);
  const filters = { q: query.q, split: query.split, source: query.source, from: query.from, to: query.to };
  const { rows, total, totalMinor } = await getSalaryPayments(filters, query.page);
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));
  const filtered = Object.values(filters).some(Boolean);

  return (
    <>
      <PageHeader title="Salary Payments" crumbs={[["Dashboard", "/admin"], ["Salary Payments"]]} description="Every confirmed salary pay-in across all users, from the payment provider or from an admin test run." />
      <Panel>
        <Section
          title="All Salary Payments"
          tools={<span className="text-sm text-muted">{total} payments · {formatMoney(totalMinor, { trim: true })}{filtered ? " matching" : " in total"}</span>}
          footer={
            <>
              <span className="text-muted">Showing {rows.length} of {total} payments</span>
              <Pagination page={query.page} pages={pages} hrefFor={(page) => withQuery("/admin/transactions", filters, { page })} />
            </>
          }
        >
          <form action="/admin/transactions" role="search" aria-label="Filter salary payments" className="grid gap-3 rounded-md border border-line bg-surface p-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]">
            <div>
              <label htmlFor="f-q" className="label">Search</label>
              <input id="f-q" name="q" type="search" defaultValue={query.q} placeholder="Name, email or reference" className="input mt-1.5" />
            </div>
            <div>
              <label htmlFor="f-split" className="label">Split</label>
              <select id="f-split" name="split" defaultValue={query.split ?? ""} className="input mt-1.5">
                <option value="">Any</option>
                <option value="split">Split</option>
                <option value="unsplit">Not split</option>
              </select>
            </div>
            <div>
              <label htmlFor="f-source" className="label">Source</label>
              <select id="f-source" name="source" defaultValue={query.source ?? ""} className="input mt-1.5">
                <option value="">Any</option>
                <option value="provider">Provider</option>
                <option value="admin">Admin test</option>
              </select>
            </div>
            <div>
              <label htmlFor="f-from" className="label">From</label>
              <input id="f-from" name="from" type="date" defaultValue={query.from} className="input mt-1.5" />
            </div>
            <div>
              <label htmlFor="f-to" className="label">To</label>
              <input id="f-to" name="to" type="date" defaultValue={query.to} className="input mt-1.5" />
            </div>
            <div className="flex items-end gap-2">
              <button className="btn btn-primary h-12">Apply</button>
              {filtered && <Link href="/admin/transactions" className="btn btn-secondary h-12">Clear</Link>}
            </div>
          </form>

          <Sheet>
            {rows.length === 0 ? (
              <EmptyState title={filtered ? "No payments match" : "No salary payments yet"}>{filtered ? "Try different filters." : "Confirmed pay-ins appear here."}</EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="table min-w-[960px]">
                  <caption className="sr-only">Salary payments, newest first</caption>
                  <thead>
                    <tr>
                      <th scope="col">Employee</th>
                      <th scope="col">Provider Reference</th>
                      <th scope="col">Sender</th>
                      <th scope="col">Received</th>
                      <th scope="col">Split</th>
                      <th scope="col">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ payIn, user, execution }) => (
                      <tr key={payIn.id}>
                        <td><UserCell user={user} href={`/admin/users/${user.id}`} /></td>
                        <td className="font-mono text-xs">{payIn.providerReference}</td>
                        <td>{payIn.senderName === ADMIN_SENDER ? <Badge tone="neutral">Admin test</Badge> : <span className="text-sm">{payIn.senderName ?? "Bank transfer"}</span>}</td>
                        <td className="whitespace-nowrap">{formatTableDate(payIn.receivedAt)}</td>
                        <td><ExecutionStatus status={execution?.status ?? null} /></td>
                        <td className="font-medium whitespace-nowrap text-positive tabular-nums">{formatMoney(payIn.amountMinor, { trim: true })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Sheet>
        </Section>
      </Panel>
    </>
  );
}
