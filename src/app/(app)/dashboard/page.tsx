import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { dismissNotification, openNotification, retryAccountProvisioning } from "@/app/actions/account";
import { CashFlowChart } from "@/components/dashboard/cash-flow-chart";
import { SalaryBalance } from "@/components/dashboard/salary-balance";
import { SETUP_STEPS, SetupChecklist, type SetupStep, WelcomeDialog } from "@/components/dashboard/setup-dialogs";
import { ActionButton } from "@/components/form";
import { ArrowRightIcon } from "@/components/icons";
import Image from "next/image";
import { Badge, Icon, Notice, StatusBadge } from "@/components/ui";
import { greeting, longDateParts, monthLabel, monthLabelLong, formatShortDate, nextSalaryDate } from "@/lib/dates";
import { accentOf, categoryIcon } from "@/lib/constants";
import { formatMoney } from "@/lib/money";
import type { Transaction } from "@/server/db/schema";
import { getBeneficiaries, getDashboard, getLatestUnreadNotification, getMonthlyFlow, getTransactions } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Dashboard" };

const ACTIVITY_FILTERS = {
  all: { label: "All Transactions", type: undefined },
  wallets: { label: "Wallets", type: "wallet_allocation" },
  beneficiaries: { label: "Beneficiaries", type: "beneficiary_transfer" },
  splits: { label: "Splits", type: undefined },
} as const;
type ActivityFilter = keyof typeof ACTIVITY_FILTERS;

const RANGES = [6, 9, 12] as const;

/** Money into the salary account is +, money out of it is -. */
const SIGN: Record<Transaction["type"], string> = { salary_in: "+", wallet_to_salary: "+", wallet_allocation: "-", beneficiary_transfer: "-" };

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const query = await searchParams;
  const activity: ActivityFilter = typeof query.activity === "string" && query.activity in ACTIVITY_FILTERS ? (query.activity as ActivityFilter) : "all";
  const range = RANGES.find((r) => String(r) === query.months) ?? 9;
  const setup = SETUP_STEPS.find((s) => s === query.setup) as SetupStep | undefined;

  const user = await requireUser();
  const [data, flow, notification, activityPage, beneficiaryList] = await Promise.all([
    getDashboard(user.id),
    getMonthlyFlow(user.id, range),
    getLatestUnreadNotification(user.id),
    getTransactions(user.id, { type: ACTIVITY_FILTERS[activity].type }, 1, 5),
    getBeneficiaries(user.id),
  ]);
  const { account, balances, month } = data;
  const verified = user.kycStatus === "approved";
  const expected = user.salaryDay ? nextSalaryDate(user.salaryDay) : null;
  const unsplitTotal = data.unsplit.reduce((sum, p) => sum + p.amountMinor, 0);
  const allocated = month.toWalletsMinor + month.toBeneficiariesMinor;
  const remaining = Math.max(0, month.salaryMinor - allocated);
  const lastMonth = flow.at(-2);
  const salaryChange = lastMonth && lastMonth.salaryMinor > 0 ? Math.round(((month.salaryMinor - lastMonth.salaryMinor) / lastMonth.salaryMinor) * 100) : null;
  const [weekday, date] = longDateParts();
  const lastSplit = data.executions[0];
  const activeAccount = account?.status === "active" && account.accountNumber ? { accountNumber: account.accountNumber, accountName: account.accountName ?? "", bankName: account.bankName ?? "" } : null;

  const categoryOf = (txn: Transaction) =>
    txn.walletId
      ? data.wallets.find((w) => w.id === txn.walletId)?.category ?? "Wallet"
      : txn.beneficiaryId
        ? beneficiaryList.find((b) => b.id === txn.beneficiaryId)?.category ?? "Beneficiary"
        : txn.type === "salary_in"
          ? "Salary"
          : "Withdrawal";

  return (
    <div data-full-bleed className="pb-12">
      {/* Hero */}
      <section
        aria-label="Welcome"
        className="overflow-hidden"
        style={{
          backgroundImage:
            "radial-gradient(446px 361px at 67% 112%, rgb(51 167 245 / 0.23), rgb(51 167 245 / 0.17) 45%, transparent), radial-gradient(533px 375px at 13% 115%, rgb(51 167 245 / 0.31), transparent), linear-gradient(90deg, #000, #121212)",
        }}
      >
        <div className="relative mx-auto flex min-h-[341px] max-w-360 items-end px-4 pt-24 pb-5 sm:px-9">
          {notification && <NotificationStack id={notification.id} title={notification.title} body={notification.body} />}

          <div className="relative flex w-full flex-wrap items-end justify-between gap-6">
            <div className="space-y-3">
              <h1 className="font-display text-[32px] leading-tight font-normal text-white sm:text-[38px]">
                {greeting()}, {user.firstName || "there"}!
              </h1>
              <p className="text-base text-[#c1c1c1]">
                <span className="font-medium text-white">{weekday}</span> {date}
              </p>
            </div>
            <div className="flex gap-3">
              <Link href="/statement" className="flex h-[60px] items-center gap-2 rounded-sm bg-black/20 px-5 text-sm text-white shadow-[0_0_1px_0_#00000040] ring-1 ring-white/10 hover:bg-white/10">
                Export
                <Icon name="export" size={16} />
              </Link>
              <Link href="/wallets?new=1" className="btn btn-primary h-[60px] px-5 font-normal">
                <Icon name="add" size={16} />
                Create Wallet
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-360">
        {/* Things the user has to act on before money can move. */}
        <div className="space-y-3 px-4 pt-5 empty:hidden sm:px-9">
          {!verified && <OnboardingCard status={user.kycStatus} />}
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
            <Notice tone="neutral" title="You have no active split rules" action={<Link className="btn btn-secondary btn-sm" href="/dashboard?setup=income" scroll={false}>Open setup checklist</Link>}>
              Without active rules, incoming salary simply stays in your salary account.
            </Notice>
          )}
          {verified && unsplitTotal > 0 && data.counts.activeRules > 0 && (
            <Notice tone="good" title={`${formatMoney(unsplitTotal)} of salary has not been split yet`} action={<Link className="btn btn-primary btn-sm" href="/split#run-now">Review and run now</Link>} />
          )}
        </div>

        {/* Key figures */}
        <section aria-label="Balances" className="flex flex-col gap-5 px-4 py-5 sm:px-9 lg:flex-row lg:items-end">
          <SalaryBalance
            amount={formatMoney(balances.salaryMinor, { trim: true })}
            account={activeAccount}
            note={verified ? "Your dedicated account is being set up." : "You get a dedicated salary account once you are verified."}
          />
          <div className="grid flex-1 gap-5 sm:grid-cols-3">
            <MetricCard
              href="/split"
              title="Split Allocation"
              value={formatMoney(allocated, { trim: true })}
              left={`${data.counts.activeRules} split${data.counts.activeRules === 1 ? "" : "s"} running`}
              right={
                month.salaryMinor > 0 && (
                  <span className="flex items-center gap-1 text-positive">
                    <Icon name="arrow-up" size={15} />
                    {percent(allocated, month.salaryMinor)}% of Salary
                  </span>
                )
              }
            />
            <MetricCard
              href="/wallets"
              title="Total in Wallets"
              value={formatMoney(data.totalWalletMinor, { trim: true })}
              left="Active wallets"
              right={<span className="text-black">{data.wallets.length} wallet{data.wallets.length === 1 ? "" : "s"}</span>}
            />
            <MetricCard
              href="/settings"
              title="Expected Next Split Run"
              value={expected ? formatShortDate(expected, "UTC") : "Not set"}
              left="Fund Status:"
              right={unsplitTotal > 0 ? <Badge tone="good">Ready to split</Badge> : <Badge tone="bad">Awaiting salary</Badge>}
            />
          </div>
        </section>

        <div className="px-4 sm:px-5">
          <div className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-2 pb-5 sm:p-4">
            <div className="flex flex-col gap-4 xl:flex-row">
              {/* Monthly flow */}
              <section aria-labelledby="flow-heading" className="flex min-w-0 flex-1 flex-col gap-5 px-2 pt-3.5 pb-4 sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-[17px]">
                    <h2 id="flow-heading" className="text-base font-normal">Salary Allocation &amp; Split Cash Flow</h2>
                    <p className="flex flex-wrap items-baseline gap-2.5">
                      <span className="text-[32px] font-medium">{formatMoney(month.salaryMinor, { trim: true })}</span>
                      {salaryChange !== null ? (
                        <>
                          <span className={`text-xs ${salaryChange >= 0 ? "text-positive" : "text-negative"}`}>
                            {salaryChange >= 0 ? "+" : ""}
                            {salaryChange}%
                          </span>
                          <span className="text-xs text-muted">from last month</span>
                        </>
                      ) : (
                        <span className="text-xs text-muted">salary received this month</span>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-6">
                    <div className="flex gap-[18px] text-sm">
                      <span className="flex items-center gap-2"><span className="size-[7px] rounded-full bg-brand-500" />Wallets</span>
                      <span className="flex items-center gap-2"><span className="size-[7px] rounded-full bg-ink" />Beneficiaries</span>
                    </div>
                    <details className="relative">
                      <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-sm border border-line bg-[#faf9f6] px-4 text-sm [&::-webkit-details-marker]:hidden">
                        {monthLabel(flow[0].month)} – {monthLabel(flow.at(-1)!.month)}
                        <Icon name="arrow-right-gray" size={16} className="rotate-90" />
                      </summary>
                      <div className="absolute right-0 z-10 mt-2 w-40 overflow-hidden rounded-sm border border-line bg-surface py-1 text-sm shadow-lg">
                        {RANGES.map((r) => (
                          <Link
                            key={r}
                            href={`/dashboard?months=${r}${activity === "all" ? "" : `&activity=${activity}`}`}
                            aria-current={r === range ? "true" : undefined}
                            scroll={false}
                            className="block px-4 py-2 hover:bg-panel aria-[current]:font-semibold"
                          >
                            Last {r} months
                          </Link>
                        ))}
                      </div>
                    </details>
                  </div>
                </div>
                <CashFlowChart
                  months={flow.map((m) => ({ label: monthLabel(m.month), longLabel: monthLabelLong(m.month), walletsMinor: m.toWalletsMinor, beneficiariesMinor: m.toBeneficiariesMinor }))}
                />
              </section>

              {/* This month's salary, by where it went */}
              <section aria-labelledby="partition-heading" className="flex flex-col gap-4 rounded-xl border border-line bg-panel p-2 xl:h-[460px] xl:w-[420px] xl:shrink-0">
                <div className="flex items-center justify-between px-5 pt-3">
                  <h2 id="partition-heading" className="text-lg font-normal">Salary Partition</h2>
                  <Link href="/split" className="flex items-center gap-1 text-base text-brand-500">
                    See rules <Icon name="arrow-right-blue" size={18} />
                  </Link>
                </div>
                <div className="flex flex-1 flex-col justify-end gap-[49px] rounded-md border border-line bg-surface p-5">
                  <SalaryGauge salary={month.salaryMinor} wallets={month.toWalletsMinor} beneficiaries={month.toBeneficiariesMinor} remaining={remaining} />
                  <div className="flex gap-7">
                    <PartitionLink href="/wallets" color="bg-brand-500" amount={month.toWalletsMinor} label="Wallets" />
                    <PartitionLink href="/beneficiaries" color="bg-ink" amount={month.toBeneficiariesMinor} label="Beneficiaries" />
                  </div>
                </div>
              </section>
            </div>

            <div className="flex flex-col gap-4 xl:flex-row">
              {/* Recent activity */}
              <section aria-labelledby="activity-heading" className="flex min-w-0 flex-1 flex-col gap-2.5 rounded-xl border border-line bg-panel p-2">
                <div className="flex flex-wrap items-center gap-3 px-4 py-0.5">
                  <h2 id="activity-heading" className="flex-1 text-lg font-normal whitespace-nowrap">Recent Activity &amp; Splits</h2>
                  <form action="/transactions" role="search" className="flex h-10 w-[146px] items-center gap-3 rounded-sm border border-line px-3.5 focus-within:border-brand-500">
                    <Icon name="search-normal" size={20} />
                    <label htmlFor="activity-search" className="sr-only">Search transactions</label>
                    <input id="activity-search" name="q" placeholder="Search" className="w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-[#60635f]" />
                  </form>
                  <nav aria-label="Filter activity" className="flex h-10 items-center rounded-sm border border-line bg-[#e4e4e445] p-0.5">
                    {(Object.keys(ACTIVITY_FILTERS) as ActivityFilter[]).map((key) => (
                      <Link
                        key={key}
                        href={`/dashboard?${new URLSearchParams({ ...(key === "all" ? {} : { activity: key }), ...(range === 9 ? {} : { months: String(range) }) })}`}
                        scroll={false}
                        aria-current={key === activity ? "true" : undefined}
                        className={`flex h-full items-center rounded-[10px] px-2 text-sm whitespace-nowrap text-black ${key === activity ? "bg-surface" : "hover:bg-surface/60"}`}
                      >
                        {ACTIVITY_FILTERS[key].label}
                      </Link>
                    ))}
                  </nav>
                </div>

                {lastSplit && activity !== "splits" && (
                  <Link href={`/split/executions/${lastSplit.id}`} className="mx-1 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line bg-surface px-3 py-2 text-sm hover:bg-panel/60">
                    <span className="text-muted">Last split, {formatShortDate(lastSplit.createdAt)}:</span>
                    <span className="tabular-nums">{formatMoney(lastSplit.salaryMinor, { trim: true })} salary</span>
                    <span className="text-brand-500 tabular-nums">{formatMoney(lastSplit.toWalletsMinor, { trim: true })} to wallets</span>
                    <span className="tabular-nums">{formatMoney(lastSplit.toBeneficiariesMinor, { trim: true })} to beneficiaries</span>
                    <span className="text-muted tabular-nums">{formatMoney(lastSplit.remainingMinor, { trim: true })} left</span>
                    <StatusBadge status={lastSplit.status} />
                  </Link>
                )}

                {activity === "splits" ? (
                  <div className="overflow-x-auto rounded-md border border-line bg-surface">
                    {data.executions.length === 0 ? (
                      <p className="px-4 py-10 text-center text-sm text-muted">Each time a salary is split, the result appears here: what went to wallets, to beneficiaries, and what stayed.</p>
                    ) : (
                      <table className="w-full min-w-[640px] text-left text-sm">
                        <caption className="sr-only">Recent splits</caption>
                        <thead>
                          <tr className="h-[46px] border-b border-line text-xs text-muted">
                            <th scope="col" className="pl-4 font-normal">Date</th>
                            <th scope="col" className="font-normal">Salary</th>
                            <th scope="col" className="font-normal">To wallets</th>
                            <th scope="col" className="font-normal">To beneficiaries</th>
                            <th scope="col" className="font-normal">Left in salary</th>
                            <th scope="col" className="font-normal">Status</th>
                            <th scope="col"><span className="sr-only">Details</span></th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.executions.map((execution) => (
                            <tr key={execution.id} className="h-[50px] border-b border-line last:border-b-0">
                              <td className="pl-4 whitespace-nowrap">
                                {formatShortDate(execution.createdAt)}
                                <span className="block text-[11px] text-muted">{execution.trigger === "auto" ? "Automatic" : "Run now"}</span>
                              </td>
                              <td className="tabular-nums">{formatMoney(execution.salaryMinor, { trim: true })}</td>
                              <td className="text-brand-500 tabular-nums">{formatMoney(execution.toWalletsMinor, { trim: true })}</td>
                              <td className="tabular-nums">{formatMoney(execution.toBeneficiariesMinor, { trim: true })}</td>
                              <td className="tabular-nums">{formatMoney(execution.remainingMinor, { trim: true })}</td>
                              <td><StatusBadge status={execution.status} /></td>
                              <td className="pr-4 text-right">
                                <Link href={`/split/executions/${execution.id}`} className="inline-flex rounded p-1 hover:bg-panel" aria-label={`Details of the split on ${formatShortDate(execution.createdAt)}`}>
                                  <Icon name="arrow-right" size={18} />
                                </Link>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                ) : (
                <div className="overflow-x-auto rounded-md border border-line bg-surface">
                  {activityPage.rows.length === 0 ? (
                    <div className="px-4 py-12 text-center">
                      <p className="text-lg text-ink">No activity yet</p>
                      <p className="mt-1 text-sm text-muted">{activity === "all" ? "Activities will be displayed here." : "Nothing of this type yet."}</p>
                    </div>
                  ) : (
                    <table className="w-full min-w-[640px] text-left text-sm">
                      <caption className="sr-only">Recent activity</caption>
                      <thead>
                        <tr className="h-[46px] border-b border-line text-xs text-muted">
                          <th scope="col" className="pl-4 font-normal">Destination / Rule</th>
                          <th scope="col" className="font-normal">Category</th>
                          <th scope="col" className="font-normal">Date</th>
                          <th scope="col" className="font-normal">Status</th>
                          <th scope="col" className="font-normal">Amount</th>
                          <th scope="col"><span className="sr-only">Details</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {activityPage.rows.map((txn) => (
                          <tr key={txn.id} className="h-[50px] border-b border-line last:border-b-0">
                            <td className="pl-4">
                              <span className="flex items-center gap-3.5">
                                <span className="flex size-5 shrink-0 items-center justify-center rounded-[3px] bg-brand-500/5">
                                  <Icon name="split" size={14} />
                                </span>
                                <span className="truncate">{txn.destinationLabel}</span>
                              </span>
                            </td>
                            <td>
                              <span className="inline-block rounded-[8px] border border-line bg-panel px-3 py-[5px] text-black">{categoryOf(txn)}</span>
                            </td>
                            <td className="whitespace-nowrap">{formatShortDate(txn.createdAt)}</td>
                            <td><StatusBadge status={txn.status} /></td>
                            <td className="font-medium whitespace-nowrap text-brand-500 tabular-nums">
                              {SIGN[txn.type]}
                              {formatMoney(txn.amountMinor, { trim: true })}
                            </td>
                            <td className="pr-4 text-right">
                              <Link href={`/transactions?view=${txn.id}`} className="inline-flex rounded p-1 hover:bg-panel" aria-label={`Details for ${txn.description}`}>
                                <Icon name="arrow-right" size={18} />
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
                )}

                <div className="flex items-center justify-between px-2.5 py-1.5 text-sm">
                  {activity === "splits" ? (
                    <>
                      <p className="text-gray-600">Showing your {data.executions.length} most recent split{data.executions.length === 1 ? "" : "s"}</p>
                      <Link href="/split#history" className="flex items-center text-brand-500">
                        View Split History <Icon name="arrow-right-blue" size={18} />
                      </Link>
                    </>
                  ) : (
                    <>
                      <p className="text-gray-600">
                        Showing {activityPage.rows.length} of {activityPage.total} activity entr{activityPage.total === 1 ? "y" : "ies"}
                      </p>
                      <Link href="/transactions" className="flex items-center text-brand-500">
                        View Full Ledger <Icon name="arrow-right-blue" size={18} />
                      </Link>
                    </>
                  )}
                </div>
              </section>

              {/* Wallets */}
              <section aria-labelledby="wallets-heading" className="flex flex-col gap-4 overflow-hidden rounded-xl border border-line bg-panel p-2 xl:h-[255px] xl:w-[420px] xl:shrink-0">
                <div className="flex items-center justify-between px-5 pt-3">
                  <h2 id="wallets-heading" className="text-lg font-normal">Wallets</h2>
                  <Link href="/wallets" aria-label="All wallets">
                    <Icon name="arrow-right" size={18} />
                  </Link>
                </div>
                {data.wallets.length === 0 ? (
                  <div className="flex flex-1 flex-col items-center justify-center rounded-md p-6 text-center">
                    <p className="text-lg text-ink">No wallet yet</p>
                    <p className="mt-1 max-w-56 text-sm text-ink">You have no wallet to display yet. Create a wallet</p>
                    <Link href="/wallets?new=1" className="btn btn-primary btn-sm mt-3">Create Wallet</Link>
                  </div>
                ) : (
                  <ul className="flex flex-col">
                    {data.wallets.slice(0, 3).map((wallet, index, shown) => {
                      const style = { ...accentOf(wallet.accentColor), icon: categoryIcon(wallet.category) };
                      return (
                        <li key={wallet.id} className={index < shown.length - 1 ? "-mb-11" : ""}>
                          <Link
                            href={`/wallets/${wallet.id}`}
                            className="relative flex h-[115px] items-start justify-between rounded-[22px] px-4 pt-4 shadow-[-1px_-2px_62.4px_0_#0000000d]"
                            style={{ backgroundImage: `linear-gradient(to bottom, ${style.tint}, ${style.tint}00)`, backgroundColor: "white" }}
                          >
                            <span className="flex min-w-0 items-center gap-[9px]">
                              <span className="flex size-[39px] shrink-0 items-center justify-center rounded-[5.85px]" style={{ backgroundColor: style.solid }}>
                                <Icon name={style.icon} size={27.3} />
                              </span>
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-medium text-black">{wallet.name}</span>
                                <span className="block text-xs text-muted">{wallet.category}</span>
                              </span>
                            </span>
                            <span className="pt-2 text-lg text-ink tabular-nums">{formatMoney(wallet.balanceMinor, { trim: true })}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          </div>
        </div>

      </div>

      {setup && <SetupChecklist step={setup} user={user} walletCount={data.wallets.length} beneficiaryCount={beneficiaryList.length} />}
      {!setup && query.welcome === "1" && <WelcomeDialog firstName={user.firstName} verified={verified} />}
    </div>
  );
}

function MetricCard({ href, title, value, left, right }: { href: string; title: string; value: string; left: ReactNode; right: ReactNode }) {
  return (
    <Link href={href} className="flex h-[168px] flex-col gap-1 rounded-md bg-linear-to-b from-brand-tint to-brand-tint/0 p-5 hover:from-brand-100">
      <span className="flex items-center justify-between text-base text-ink">
        {title}
        <Icon name="arrow-right" size={18} />
      </span>
      <span className="flex h-20 items-end text-[28px] leading-10 font-semibold text-ink tabular-nums xl:text-[32px]">{value}</span>
      <span className="flex items-center justify-between gap-2 text-sm text-muted">
        <span>{left}</span>
        {right}
      </span>
    </Link>
  );
}

function PartitionLink({ href, color, amount, label }: { href: string; color: string; amount: number; label: string }) {
  return (
    <Link href={href} className="flex min-w-0 flex-1 items-center gap-2.5">
      <span className={`h-[38px] w-1 shrink-0 rounded-[2px] ${color}`} />
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-medium text-ink tabular-nums">{formatMoney(amount, { trim: true })}</span>
        <span className="block text-xs text-muted">{label}</span>
      </span>
      <Icon name="arrow-right-gray" size={16} />
    </Link>
  );
}

/**
 * Ring gauge of this month's salary: clockwise from the top, sent to
 * beneficiaries (black), still in the salary account (grey), moved to wallets (blue).
 */
function SalaryGauge({ salary, wallets, beneficiaries, remaining }: { salary: number; wallets: number; beneficiaries: number; remaining: number }) {
  const radius = 88;
  const circumference = 2 * Math.PI * radius;
  const gap = salary > 0 ? 14 : 0; // room for the rounded ends between segments
  const segments = [
    { value: beneficiaries, color: "var(--color-ink)" },
    { value: remaining, color: "var(--color-line)" },
    { value: wallets, color: "var(--color-brand-500)" },
  ].filter((s) => s.value > 0);
  let offset = 0;

  return (
    <div className="flex h-[220px] items-center justify-center">
      <div className="relative size-[200px]">
        <svg viewBox="0 0 200 200" className="absolute inset-0 -rotate-90" aria-hidden>
          {/* The svg is turned -90° so segments start at 12 o'clock; (96, 100) lands at (100, 104). */}
          {salary === 0 && <circle cx="96" cy="100" r={radius} fill="none" stroke="var(--color-line)" strokeWidth="10" />}
          {segments.map((segment) => {
            const length = Math.max(0, (segment.value / salary) * circumference - (segments.length > 1 ? gap : 0));
            const dash = offset;
            offset += (segment.value / salary) * circumference;
            return (
              <circle
                key={segment.color}
                cx="96"
                cy="100"
                r={radius}
                fill="none"
                stroke={segment.color}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={`${length} ${circumference}`}
                strokeDashoffset={-dash - (segments.length > 1 ? gap / 2 : 0)}
              />
            );
          })}
        </svg>
        <Image src="/figma/balance-ring.png" alt="" width={172} height={172} unoptimized className="absolute top-5 left-3.5 size-[172px] max-w-none" />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center">
          <p className="w-[90px] text-[10px] font-medium text-black">Salary Remaining</p>
          <p className="text-[22px] font-semibold text-ink tabular-nums">{formatMoney(remaining, { trim: true })}</p>
          <p className={`text-[10px] ${salary > 0 ? "text-positive" : "text-muted"}`}>{salary > 0 ? `${percent(remaining, salary)}% Left` : "No salary yet this month"}</p>
        </div>
        <span className="sr-only">
          This month: {formatMoney(salary)} salary, {formatMoney(wallets)} to wallets, {formatMoney(beneficiaries)} to beneficiaries, {formatMoney(remaining)} remaining.
        </span>
      </div>
    </div>
  );
}

/** "Complete Onboarding": the design's card for anyone not yet verified. */
function OnboardingCard({ status }: { status: string }) {
  const text: Record<string, string> = {
    pending_review: "Your verification is being reviewed. Splitting and your dedicated account number unlock once it is approved.",
    action_required: "Your verification needs another look. Finish it to unlock splitting and get a dedicated account number.",
    rejected: "Your verification was not approved. Try again to unlock splitting and get a dedicated account number.",
  };
  const reviewing = status === "pending_review";
  return (
    <section aria-labelledby="onboarding-title" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-300 bg-linear-to-r from-surface to-brand-tint px-5 py-5">
      <div className="flex min-w-0 items-center gap-4">
        <Image src="/figma/onboarding.png" alt="" width={38} height={48} className="shrink-0" />
        <div className="min-w-0">
          <h2 id="onboarding-title" className="w-fit bg-linear-to-r from-brand-500 to-[#0b3f6b] bg-clip-text text-base font-semibold text-transparent">
            Complete Onboarding
          </h2>
          <p className="text-sm text-ink">{text[status] ?? "Verify your account to unlock splitting and get a dedicated account number"}</p>
        </div>
      </div>
      <Link className="btn btn-primary h-[60px] px-5" href="/verification">
        {reviewing ? "View verification" : "Complete Onboarding"} <ArrowRightIcon size={18} />
      </Link>
    </section>
  );
}

function NotificationStack({ id, title, body }: { id: string; title: string; body: string }) {
  const glow = "radial-gradient(180px 160px at 24% 81%, rgb(51 167 245 / 0.23), rgb(51 167 245 / 0.17) 45%, transparent)";
  return (
    <div className="absolute top-[98px] left-[calc(50%-162px)] hidden h-[415px] w-[469px] lg:block">
      <div aria-hidden className="absolute top-[140px] left-[83px] h-[323px] w-[329px] rotate-[4.21deg] rounded-md bg-black/25 opacity-15" style={{ backgroundImage: glow }} />
      <div aria-hidden className="absolute top-[56px] left-[43px] h-[323px] w-[329px] rotate-[3.1deg] rounded-md bg-black opacity-35" style={{ backgroundImage: glow }} />
      <div className="absolute top-0 left-0 flex h-[323px] w-[329px] flex-col gap-12 rounded-md bg-black p-5" style={{ backgroundImage: glow }}>
        <div className="flex items-center justify-between text-sm">
          <span className="flex items-center gap-2 text-white">
            <Icon name="notification-white" size={14} />
            Notification
          </span>
          <span className="flex items-center gap-3">
            <form action={openNotification}>
              <input type="hidden" name="id" value={id} />
              <button type="submit" className="flex cursor-pointer items-center gap-1 text-brand-500">
                View <Icon name="arrow-right-blue-sm" size={14} />
              </button>
            </form>
            <form action={dismissNotification}>
              <input type="hidden" name="id" value={id} />
              <button type="submit" aria-label="Dismiss notification" title="Dismiss" className="flex size-6 cursor-pointer items-center justify-center rounded-full text-lg leading-none text-gray-400 hover:bg-white/10 hover:text-white">
                ×
              </button>
            </form>
          </span>
        </div>
        <div>
          <p className="line-clamp-2 text-lg leading-[27px] text-white">{title}</p>
          <p className="mt-2 line-clamp-2 text-sm text-gray-400">{body}</p>
        </div>
      </div>
    </div>
  );
}
