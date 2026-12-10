import type { Metadata } from "next";
import Link from "next/link";
import { KycCell, PayAction, UserCell } from "@/components/admin-ui";
import { EyeIcon } from "@/components/icons";
import { formatTableDate } from "@/components/transaction-table";
import { EmptyState, FilterTabs, MetricCard, PageHeader, Pagination, Panel, Section, SearchBox, Sheet } from "@/components/ui";
import { maskAccount } from "@/lib/constants";
import { parseAdminQuery, withQuery } from "@/lib/filters";
import { formatMoney } from "@/lib/money";
import { ADMIN_PAGE_SIZE, getAdminOverview, getAdminUsers } from "@/server/admin";
import { env } from "@/server/env";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Manage users" };

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/** FR-30: every customer, with search and verification filter. */
export default async function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  await requireAdmin();
  const query = parseAdminQuery(await searchParams);
  const status = query.status ?? "all";
  const [stats, { rows, total }] = await Promise.all([getAdminOverview(), getAdminUsers({ q: query.q, status }, query.page)]);
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));
  const current = { q: query.q, status: status === "all" ? undefined : status };
  const payInsAllowed = env().ALLOW_SIMULATED_PAYIN === "true";
  const rate = stats.totalUsers ? Math.round((stats.verifiedUsers / stats.totalUsers) * 100) : 0;

  return (
    <>
      <PageHeader title="Users" crumbs={[["Dashboard", "/admin"], ["Manage Users"]]} />

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <MetricCard href="/admin/users" title="Total Users" value={stats.totalUsers} footer={<span>Registered customers</span>} />
        <MetricCard href="/admin/users?status=verified" title="Verified Users" value={stats.verifiedUsers} footer={<span>{rate}% verification rate</span>} />
        <MetricCard href="/admin/users?status=unverified" title="Unverified Users" value={stats.unverifiedUsers} footer={<span>{stats.pendingUsers} pending compliance review</span>} />
      </div>

      <Panel>
        <Section
          title="All Users"
          tools={
            <>
              <SearchBox action="/admin/users" defaultValue={query.q} keep={{ status: current.status }} label="Search by name or email" className="w-52" />
              <FilterTabs
                label="Verification"
                items={(["all", "verified", "unverified"] as const).map((s) => ({
                  label: s[0].toUpperCase() + s.slice(1),
                  href: withQuery("/admin/users", current, { status: s === "all" ? undefined : s, page: undefined }),
                  active: status === s,
                }))}
              />
            </>
          }
          footer={
            <>
              <span className="text-muted">Showing {rows.length} of {total} users</span>
              <Pagination page={query.page} pages={pages} hrefFor={(page) => withQuery("/admin/users", current, { page })} />
            </>
          }
        >
          <Sheet>
            {rows.length === 0 ? (
              <EmptyState title={query.q || status !== "all" ? "No users match" : "No users yet"}>
                {query.q || status !== "all" ? "Try a different search or filter." : "Customers appear here when they sign up."}
              </EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="table min-w-[1080px]">
                  <caption className="sr-only">Users</caption>
                  <thead>
                    <tr>
                      <th scope="col">Employee</th>
                      <th scope="col">Country</th>
                      <th scope="col">Date Joined</th>
                      <th scope="col">KYC Verification</th>
                      <th scope="col">Salary Account</th>
                      <th scope="col">Total Amount Paid</th>
                      <th scope="col">Pay Date</th>
                      <th scope="col">Last Salary</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ user, account, totalPaidMinor, lastPaidMinor, eligibility }) => (
                      <tr key={user.id}>
                        <td><UserCell user={user} href={`/admin/users/${user.id}`} /></td>
                        <td>{user.country === "NG" ? "Nigeria" : (user.country ?? "—")}</td>
                        <td className="whitespace-nowrap">{formatTableDate(user.createdAt)}</td>
                        <td><KycCell status={user.kycStatus} /></td>
                        <td>
                          {account?.status === "active" && account.accountNumber ? (
                            <span className="block">
                              <span className="block text-sm whitespace-nowrap">{account.bankName}</span>
                              <span className="block text-xs text-muted tabular-nums">{maskAccount(account.accountNumber)} NGN</span>
                            </span>
                          ) : (
                            <span className="text-xs text-muted">{account ? (account.status === "failed" ? "Setup failed" : "Being set up") : "None yet"}</span>
                          )}
                        </td>
                        <td className="font-medium whitespace-nowrap tabular-nums">{formatMoney(totalPaidMinor, { trim: true })}</td>
                        <td>{user.salaryDay ? ordinal(user.salaryDay) : "—"}</td>
                        <td className="whitespace-nowrap tabular-nums">{lastPaidMinor ? formatMoney(lastPaidMinor, { trim: true }) : "—"}</td>
                        <td>
                          <span className="flex items-center justify-end gap-3">
                            <PayAction userId={user.id} eligibility={eligibility} allowed={payInsAllowed} />
                            <Link href={`/admin/users/${user.id}`} aria-label={`View ${user.email}`} className="inline-flex rounded p-1 hover:bg-panel"><EyeIcon size={18} /></Link>
                          </span>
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
