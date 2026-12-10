import type { Metadata } from "next";
import Link from "next/link";
import { ExecutionStatus, KycCell, UserCell } from "@/components/admin-ui";
import { ChevronRightIcon, EyeIcon } from "@/components/icons";
import { formatTableDate } from "@/components/transaction-table";
import { EmptyState, MetricCard, Panel, Section, Sheet, StatusBadge } from "@/components/ui";
import { formatDate, greeting, longDateParts } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getAdminOverview, getAdminUsers, getSalaryPayments } from "@/server/admin";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "Admin overview" };

const RECENT = 5;

/** FR-29: platform totals, newest users and newest salary payments. */
export default async function AdminOverviewPage() {
  const admin = await requireAdmin();
  const [stats, users, payments] = await Promise.all([getAdminOverview(), getAdminUsers({}, 1, RECENT), getSalaryPayments({}, 1, RECENT)]);
  const [weekday, rest] = longDateParts();
  const rate = stats.totalUsers ? Math.round((stats.verifiedUsers / stats.totalUsers) * 100) : 0;

  return (
    <>
      <header className="mb-8 px-1">
        <h1 className="font-display text-[32px] leading-10 sm:text-[38px]">{greeting()}, {admin.firstName || "Admin"}!</h1>
        <p className="mt-2 text-base text-muted"><span className="font-medium text-ink">{weekday}</span> {rest}</p>
      </header>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard href="/admin/users" title="Total Users" value={stats.totalUsers} footer={<><span>Registered customers</span><span className="text-brand-500 underline">Browse/view all</span></>} />
        <MetricCard href="/admin/users?status=verified" title="Verified Users" value={stats.verifiedUsers} footer={<span>{rate}% verification rate</span>} />
        <MetricCard href="/admin/users?status=unverified" title="Unverified Users" value={stats.unverifiedUsers} footer={<span>{stats.pendingUsers} pending compliance review</span>} />
        <MetricCard href="/admin/transactions" title="Total Confirmed Salary" value={formatMoney(stats.confirmedSalaryMinor, { trim: true })} footer={<span>received by {stats.paidUsers} {stats.paidUsers === 1 ? "user" : "users"}</span>} />
      </div>

      <Panel className="grid gap-4 xl:grid-cols-2">
        <Section
          title="Recent Users"
          footer={
            <>
              <span className="text-muted">Showing {users.rows.length} of {users.total} users</span>
              <Link href="/admin/users" className="flex items-center gap-1 text-brand-500 hover:underline">View Full List <ChevronRightIcon size={14} /></Link>
            </>
          }
        >
          <Sheet>
            {users.rows.length === 0 ? (
              <EmptyState title="No users yet">Customers appear here when they sign up.</EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="table min-w-[560px]">
                  <caption className="sr-only">Newest users</caption>
                  <thead>
                    <tr><th scope="col">Employee</th><th scope="col">Joined</th><th scope="col">Verification</th><th scope="col">Account</th><th scope="col"><span className="sr-only">View</span></th></tr>
                  </thead>
                  <tbody>
                    {users.rows.map(({ user, account }) => (
                      <tr key={user.id}>
                        <td><UserCell user={user} /></td>
                        <td className="whitespace-nowrap">{formatDate(user.createdAt)}</td>
                        <td><KycCell status={user.kycStatus} /></td>
                        <td>{account ? <StatusBadge status={account.status} /> : <span className="text-xs text-muted">None</span>}</td>
                        <td className="text-right">
                          <Link href={`/admin/users/${user.id}`} aria-label={`View ${user.email}`} className="inline-flex rounded p-1 hover:bg-panel"><EyeIcon size={18} /></Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Sheet>
        </Section>

        <Section
          title="Recent Salary Payments"
          footer={
            <>
              <span className="text-muted">Showing {payments.rows.length} of {payments.total} payments</span>
              <Link href="/admin/transactions" className="flex items-center gap-1 text-brand-500 hover:underline">View Full Ledger <ChevronRightIcon size={14} /></Link>
            </>
          }
        >
          <Sheet>
            {payments.rows.length === 0 ? (
              <EmptyState title="No salary payments yet">Confirmed pay-ins appear here, from the provider or from an admin test run.</EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="table min-w-[560px]">
                  <caption className="sr-only">Newest salary payments</caption>
                  <thead>
                    <tr><th scope="col">Employee</th><th scope="col">Received</th><th scope="col">Split</th><th scope="col">Amount</th></tr>
                  </thead>
                  <tbody>
                    {payments.rows.map(({ payIn, user, execution }) => (
                      <tr key={payIn.id}>
                        <td><UserCell user={user} href={`/admin/users/${user.id}`} /></td>
                        <td className="whitespace-nowrap">{formatTableDate(payIn.receivedAt)}</td>
                        <td><ExecutionStatus status={execution?.status ?? null} /></td>
                        <td className="whitespace-nowrap text-positive tabular-nums">{formatMoney(payIn.amountMinor, { trim: true })}</td>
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
