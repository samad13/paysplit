import type { Metadata } from "next";
import Link from "next/link";
import { fullName, RunResultBadge, UserCell } from "@/components/admin-ui";
import { ChevronRightIcon } from "@/components/icons";
import { formatTableDate } from "@/components/transaction-table";
import { EmptyState, Notice, PageHeader, Pagination, Panel, Section, Sheet, StatusBadge } from "@/components/ui";
import { parseAdminQuery, withQuery } from "@/lib/filters";
import { formatMoney } from "@/lib/money";
import { ADMIN_PAGE_SIZE, getAdminRuns } from "@/server/admin";
import { env } from "@/server/env";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Pay-in runs" };

/** FR-32: every admin test pay-in, who sent it, for whom, and what happened. */
export default async function AdminRunsPage({ searchParams }: PageProps<"/admin/payins">) {
  await requireAdmin();
  const query = parseAdminQuery(await searchParams);
  const { rows, total } = await getAdminRuns({ userId: query.user }, query.page);
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));
  const current = { user: query.user };

  return (
    <>
      <PageHeader
        title="Pay-in Runs"
        crumbs={[["Dashboard", "/admin"], ["Pay-in Runs"]]}
        description="Test salaries sent from this console. To send one, open Manage Users and choose Pay salary next to a verified user."
        actions={<Link href="/admin/users?status=verified" className="btn btn-primary">Send a test salary</Link>}
      />
      {env().ALLOW_SIMULATED_PAYIN !== "true" && (
        <div className="mb-4"><Notice title="Test pay-ins are turned off">Set ALLOW_SIMULATED_PAYIN=true to send them. The history below stays available.</Notice></div>
      )}
      <Panel>
        <Section
          title={query.user && rows[0] ? `Runs for ${fullName(rows[0].user)}` : "Run History"}
          tools={query.user ? <Link className="text-sm text-brand-500 hover:underline" href="/admin/payins">Show all users</Link> : undefined}
          footer={
            <>
              <span className="text-muted">Showing {rows.length} of {total} runs</span>
              <Pagination page={query.page} pages={pages} hrefFor={(page) => withQuery("/admin/payins", current, { page })} />
            </>
          }
        >
          <Sheet>
            {rows.length === 0 ? (
              <EmptyState title="No runs yet">Runs appear here once an admin sends a test salary.</EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="table min-w-[960px]">
                  <caption className="sr-only">Admin pay-in runs, newest first</caption>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">User</th>
                      <th scope="col">Amount</th>
                      <th scope="col">Provider Reference</th>
                      <th scope="col">Sent By</th>
                      <th scope="col">Result</th>
                      <th scope="col">Split Status</th>
                      <th scope="col"><span className="sr-only">Details</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ run, user, admin, executionStatus }) => (
                      <tr key={run.id}>
                        <td className="whitespace-nowrap">{formatTableDate(run.createdAt)}</td>
                        <td><UserCell user={user} href={`/admin/users/${user.id}`} /></td>
                        <td className="whitespace-nowrap tabular-nums">{formatMoney(run.amountMinor, { trim: true })}</td>
                        <td className="font-mono text-xs">{run.providerReference}</td>
                        <td className="text-sm">{fullName(admin)}</td>
                        <td><RunResultBadge result={run.result} /></td>
                        <td>{executionStatus ? <StatusBadge status={executionStatus} /> : <span className="text-xs text-muted">—</span>}</td>
                        <td className="w-10 text-right">
                          <Link href={`/admin/payins/${run.id}`} aria-label={`Details of the run for ${user.email}`} className="inline-flex rounded p-1 hover:bg-panel"><ChevronRightIcon size={16} /></Link>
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
    </>
  );
}
