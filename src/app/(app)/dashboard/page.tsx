import type { Metadata } from "next";
import Link from "next/link";
import { retryAccountProvisioning } from "@/app/actions/account";
import { simulateSalary } from "@/app/actions/split";
import { CopyButton } from "@/components/client-bits";
import { ActionButton, ActionForm, Field, FormMessage, SubmitButton } from "@/components/form";
import { TransactionTable } from "@/components/transaction-table";
import { EmptyState, Notice, PageHeader, ProgressBar, Stat, StatusBadge } from "@/components/ui";
import { daysUntil, formatCalendarDate, formatDate, nextSalaryDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getDashboard } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireUser();
  const data = await getDashboard(user.id);
  const { account, balances, month } = data;
  const verified = user.kycStatus === "approved";
  const expected = user.salaryDay ? nextSalaryDate(user.salaryDay) : null;
  const unsplitTotal = data.unsplit.reduce((sum, p) => sum + p.amountMinor, 0);
  const allocatedThisMonth = month.toWalletsMinor + month.toBeneficiariesMinor;

  return (
    <>
      <PageHeader title={`Hello, ${user.firstName || "there"}`} description="Your salary, where it went, and what happens next." />

      <div className="space-y-3">
        {!verified && (
          <Notice
            title={user.kycStatus === "not_started" ? "Verify your identity to start splitting" : "Your identity verification needs attention"}
            action={<Link className="btn btn-primary btn-sm" href="/verification">{user.kycStatus === "not_started" ? "Start verification" : "Continue"}</Link>}
          >
            You can set up wallets, beneficiaries and draft rules now. Receiving salary and sending money unlock once you are verified.
          </Notice>
        )}
        {verified && account?.status === "failed" && (
          <Notice tone="bad" title="We could not set up your salary account" action={<ActionButton action={retryAccountProvisioning} variant="primary">Try again</ActionButton>}>
            {account.failureReason ?? "The payment provider did not respond."} Trying again is safe, but may not succeed straight away.
          </Notice>
        )}
        {verified && (!account || account.status === "pending") && (
          <Notice title="Your salary account is being set up" action={<ActionButton action={retryAccountProvisioning}>Check again</ActionButton>}>
            This usually takes a moment. Your account details will appear here.
          </Notice>
        )}
        {verified && data.counts.activeRules === 0 && (
          <Notice tone="neutral" title="You have no active split rules" action={<Link className="btn btn-secondary btn-sm" href="/split">Set up rules</Link>}>
            Without active rules, incoming salary simply stays in your salary account.
          </Notice>
        )}
        {verified && unsplitTotal > 0 && data.counts.activeRules > 0 && (
          <Notice tone="good" title={`${formatMoney(unsplitTotal)} of salary has not been split yet`} action={<Link className="btn btn-primary btn-sm" href="/split#run-now">Review and run now</Link>} />
        )}
      </div>

      <section aria-label="Balances" className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Salary account balance"
          value={formatMoney(balances.salaryMinor)}
          hint={balances.inFlightMinor > 0 ? `${formatMoney(balances.inFlightMinor)} more is held for transfers in progress` : "Available, unallocated salary"}
        />
        <Stat label="Total in wallets" value={formatMoney(data.totalWalletMinor)} hint={`${data.wallets.length} wallet${data.wallets.length === 1 ? "" : "s"}`} />
        <Stat label="Salary received this month" value={formatMoney(month.salaryMinor)} hint="Confirmed pay-ins only" />
        <Stat label="Allocated this month" value={formatMoney(allocatedThisMonth)} hint={`${formatMoney(month.toWalletsMinor)} to wallets · ${formatMoney(month.toBeneficiariesMinor)} sent`} />
      </section>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <section className="card" aria-labelledby="account-heading">
          <h2 id="account-heading">Salary account</h2>
          {account?.status === "active" ? (
            <>
              <p className="mt-3 text-2xl font-semibold tracking-wider tabular-nums">{account.accountNumber}</p>
              <p className="text-sm text-muted">
                {account.bankName} · {account.accountName}
              </p>
              <div className="mt-3 flex gap-2">
                <CopyButton value={account.accountNumber!} label="Copy number" />
                <CopyButton value={`${account.accountName}\n${account.accountNumber}\n${account.bankName}`} label="Copy all details" />
              </div>
              <p className="hint mt-3">Give these details to your employer or payroll team. Salary paid here is split by your rules.</p>
            </>
          ) : (
            <p className="mt-3 text-sm text-muted">
              {verified ? "Your dedicated account is being set up." : "You get a dedicated salary account once your identity is verified."}
            </p>
          )}
        </section>

        <section className="card" aria-labelledby="next-heading">
          <h2 id="next-heading">Next expected salary</h2>
          {expected ? (
            <>
              <p className="mt-3 text-2xl font-semibold">{formatCalendarDate(expected)}</p>
              <p className="text-sm text-muted">
                {daysUntil(expected) === 0 ? "Expected today" : `Expected in ${daysUntil(expected)} day${daysUntil(expected) === 1 ? "" : "s"}`} · still awaited
              </p>
              <p className="hint mt-3">
                This is your estimate, not a confirmation. The split runs when the money actually arrives, whenever that is.{" "}
                <Link className="link" href="/settings">Change day</Link>
              </p>
            </>
          ) : (
            <>
              <p className="mt-3 text-sm text-muted">Tell us which day of the month you are usually paid, and we will remind you the day before.</p>
              <Link className="btn btn-secondary btn-sm mt-3" href="/settings">Set salary day</Link>
            </>
          )}
        </section>
      </div>

      {process.env.ALLOW_SIMULATED_PAYIN === "true" && account?.status === "active" && (
        <section className="card mt-4 border-dashed" aria-labelledby="sandbox-heading">
          <h2 id="sandbox-heading">Sandbox: simulate a salary payment</h2>
          <p className="hint">
            Sends a signed test pay-in event through the same webhook handler Paystack calls. No real money moves. You can also pay this account from the Paystack demo bank.
          </p>
          <ActionForm action={simulateSalary} className="mt-3 flex flex-wrap items-start gap-3" resetOnSuccess>
            <div className="w-48">
              <Field label="Salary amount (₦)" name="amount" inputMode="decimal" placeholder="600000" required />
            </div>
            <SubmitButton variant="secondary" className="mt-[26px]">Send test salary</SubmitButton>
            <div className="mt-[26px]"><FormMessage /></div>
          </ActionForm>
        </section>
      )}

      <section className="mt-8" aria-labelledby="wallets-heading">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="wallets-heading">Wallets</h2>
          <Link className="link text-sm" href="/wallets">All wallets</Link>
        </div>
        {data.wallets.length === 0 ? (
          <EmptyState title="No wallets yet" action={<Link className="btn btn-primary" href="/wallets">Create a wallet</Link>}>
            Wallets hold the part of your salary you set aside, such as savings, rent or an emergency fund.
          </EmptyState>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.wallets.slice(0, 6).map((wallet) => (
              <li key={wallet.id} className="card">
                <Link href={`/wallets/${wallet.id}`} className="link">{wallet.name}</Link>
                <p className="text-xs text-muted">{wallet.category}</p>
                <p className="mt-2 text-xl font-semibold tabular-nums">{formatMoney(wallet.balanceMinor)}</p>
                {wallet.targetMinor && <div className="mt-2"><ProgressBar value={wallet.balanceMinor} max={wallet.targetMinor} label={`${wallet.name} progress to target`} /></div>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8" aria-labelledby="splits-heading">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="splits-heading">Recent splits</h2>
          <Link className="link text-sm" href="/split">Rules and history</Link>
        </div>
        {data.executions.length === 0 ? (
          <EmptyState title="No splits yet">Your first split appears here once salary arrives and your rules run.</EmptyState>
        ) : (
          <ul className="card divide-y divide-line p-0">
            {data.executions.map((execution) => (
              <li key={execution.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div>
                  <Link className="link" href={`/split/executions/${execution.id}`}>Split of {formatMoney(execution.salaryMinor)}</Link>
                  <p className="text-xs text-muted">
                    {formatDate(execution.createdAt)} · {formatMoney(execution.toWalletsMinor)} to wallets · {formatMoney(execution.toBeneficiariesMinor)} sent · {formatMoney(execution.remainingMinor)} left
                  </p>
                </div>
                <StatusBadge status={execution.status} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8" aria-labelledby="activity-heading">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="activity-heading">Recent activity</h2>
          <Link className="link text-sm" href="/transactions">All transactions</Link>
        </div>
        {data.recentTransactions.length === 0 ? (
          <EmptyState title="No transactions yet">Salary you receive and every movement out of it will be listed here.</EmptyState>
        ) : (
          <div className="card p-2"><TransactionTable rows={data.recentTransactions} /></div>
        )}
      </section>
    </>
  );
}
