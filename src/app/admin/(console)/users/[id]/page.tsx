import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fullName, PayAction, RunResultBadge } from "@/components/admin-ui";
import { WalletTile, walletTint } from "@/components/destinations";
import { describeRule } from "@/components/rule-summary";
import { formatTableDate, TransactionTable } from "@/components/transaction-table";
import { Badge, DetailList, EmptyState, FilterTabs, MetricCard, PageHeader, Pagination, Panel, ProgressBar, Section, SearchBox, Sheet, StatusBadge } from "@/components/ui";
import { maskAccount } from "@/lib/constants";
import { formatDate } from "@/lib/dates";
import { parseAdminQuery, withQuery } from "@/lib/filters";
import { formatMoney } from "@/lib/money";
import { getAdminRuns, getAdminUser } from "@/server/admin";
import { env } from "@/server/env";
import { getBeneficiaries, getCategoryMap, getExecutions, getLatestKycAttempt, getRules, getTransactions, getWallets } from "@/server/queries";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: "User" };

const TABS = [
  ["transactions", "Transactions"],
  ["split", "Split"],
  ["wallets", "Wallets"],
  ["beneficiaries", "Beneficiary"],
  ["profile", "Profile & Verification"],
] as const;
const PAGE = 10;
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/** FR-30: one customer, read-only. Admins can look, and send a test pay-in, but never edit customer data. */
export default async function AdminUserPage({ params, searchParams }: PageProps<"/admin/users/[id]">) {
  await requireAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await getAdminUser(id);
  if (!data) notFound();
  const { user, account, eligibility } = data;

  const query = parseAdminQuery(await searchParams);
  const tab = query.tab ?? "transactions";

  const [wallets, beneficiaries, rules] = await Promise.all([getWallets(id), getBeneficiaries(id), getRules(id)]);
  const activeRules = rules.filter((r) => r.status === "active");
  const walletTotal = wallets.reduce((sum, w) => sum + w.balanceMinor, 0);
  const categories = new Set(beneficiaries.map((b) => b.category)).size;
  const base = `/admin/users/${id}`;

  return (
    <>
      <PageHeader title="Users" crumbs={[["Dashboard", "/admin"], ["Manage Users", "/admin/users"], [fullName(user)]]} />

      <section aria-label="User" className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-linear-to-b from-panel to-surface p-5 sm:p-7">
        <div className="flex min-w-0 items-center gap-4">
          <span aria-hidden className="flex size-[72px] shrink-0 items-center justify-center rounded-full border-4 border-white bg-ink text-2xl font-medium text-white shadow">
            {(user.firstName[0] ?? user.email[0]).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-[28px] leading-9 text-ink">
              {fullName(user)} {user.kycStatus === "approved" ? <Badge tone="good">Verified</Badge> : <StatusBadge status={user.kycStatus} />}
            </p>
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
              <span className="text-base text-ink">{user.email}</span>
              <span>Country: {user.country === "NG" ? "Nigeria" : (user.country ?? "—")}</span>
              <span>Joined: {formatDate(user.createdAt)}</span>
            </p>
          </div>
        </div>
        <PayAction userId={user.id} eligibility={eligibility} allowed={env().ALLOW_SIMULATED_PAYIN === "true"} />
      </section>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard href={withQuery(base, {}, { tab: "wallets" })} title="Active Wallets" value={wallets.length} footer={<span>Cumulative balance: {formatMoney(walletTotal)}</span>} />
        <MetricCard href={withQuery(base, {}, { tab: "beneficiaries" })} title="Saved Beneficiaries" value={beneficiaries.length} footer={<span>Across {categories} {categories === 1 ? "category" : "categories"}</span>} />
        <MetricCard href={withQuery(base, {}, { tab: "split" })} title="Active Split Rules" value={activeRules.length} footer={<span>{rules.length - activeRules.length} draft or paused</span>} />
        <MetricCard title="Expected Salary Date" value={user.salaryDay ? `${ordinal(user.salaryDay)} of month` : "Not set"} footer={<span>{user.expectedSalaryMinor ? `About ${formatMoney(user.expectedSalaryMinor, { trim: true })}` : "No expected amount"}</span>} />
      </div>

      <nav aria-label="User sections" className="mb-4 inline-flex max-w-full overflow-x-auto rounded-sm border border-line bg-[#e4e4e445] p-0.5">
        {TABS.map(([key, label]) => (
          <Link
            key={key}
            href={withQuery(base, {}, { tab: key === "transactions" ? undefined : key })}
            scroll={false}
            aria-current={tab === key ? "page" : undefined}
            className={`rounded-[10px] px-3 py-2 text-sm whitespace-nowrap ${tab === key ? "bg-surface text-ink shadow-[0_0_1px_#00000040]" : "text-muted hover:text-ink"}`}
          >
            {label}
          </Link>
        ))}
      </nav>

      <Panel>
        {tab === "transactions" && <TransactionsTab userId={id} base={base} q={query.q} dest={query.dest} page={query.page} />}
        {tab === "split" && <SplitTab userId={id} rules={rules} />}
        {tab === "wallets" && <WalletsTab wallets={wallets} />}
        {tab === "beneficiaries" && <BeneficiariesTab beneficiaries={beneficiaries} />}
        {tab === "profile" && <ProfileTab userId={id} user={user} account={account} />}
      </Panel>
    </>
  );
}

async function TransactionsTab({ userId, base, q, dest, page }: { userId: string; base: string; q?: string; dest?: "wallets" | "beneficiaries"; page: number }) {
  const [{ rows, total, pages }, categories] = await Promise.all([getTransactions(userId, { search: q, scope: dest }, page, PAGE), getCategoryMap(userId)]);
  const current = { q, dest };
  return (
    <Section
      title="Financial Activity"
      tools={
        <>
          <SearchBox action={base} defaultValue={q} keep={{ dest }} label="Search this user's transactions" className="w-48" />
          <FilterTabs
            label="Destination"
            items={[
              { label: "All", href: withQuery(base, current, { dest: undefined, page: undefined }), active: !dest },
              { label: "Wallet", href: withQuery(base, current, { dest: "wallets", page: undefined }), active: dest === "wallets" },
              { label: "Beneficiary", href: withQuery(base, current, { dest: "beneficiaries", page: undefined }), active: dest === "beneficiaries" },
            ]}
          />
        </>
      }
      footer={
        <>
          <span className="text-muted">Showing {rows.length} of {total} entries</span>
          <Pagination page={page} pages={pages} hrefFor={(p) => withQuery(base, current, { page: p })} />
        </>
      }
    >
      <Sheet>{rows.length === 0 ? <EmptyState title="No transactions">Nothing matches, or this user has no activity yet.</EmptyState> : <TransactionTable rows={rows} categories={categories} hrefFor={null} />}</Sheet>
    </Section>
  );
}

async function SplitTab({ userId, rules }: { userId: string; rules: Awaited<ReturnType<typeof getRules>> }) {
  const [executions, runs] = await Promise.all([getExecutions(userId, 10), getAdminRuns({ userId }, 1, 5)]);
  return (
    <>
      <Section title="All Split Rules">
        <Sheet>
          {rules.length === 0 ? (
            <EmptyState title="No split rules">Without active rules, a salary stays in the salary account.</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="table min-w-[720px]">
                <caption className="sr-only">Split rules, in the order they run</caption>
                <thead>
                  <tr><th scope="col">Priority</th><th scope="col">Rule Name</th><th scope="col">Destination</th><th scope="col">Method</th><th scope="col">Date Created</th><th scope="col">Status</th></tr>
                </thead>
                <tbody>
                  {rules.map((rule) => (
                    <tr key={rule.id}>
                      <td>{rule.priority}</td>
                      <td>{rule.name}</td>
                      <td>{rule.destinationName} <span className="text-xs text-muted">({rule.destinationType})</span></td>
                      <td className="tabular-nums">{describeRule(rule)}</td>
                      <td className="whitespace-nowrap">{formatTableDate(rule.createdAt)}</td>
                      <td><StatusBadge status={rule.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Sheet>
      </Section>

      <Section title="Recent Split Runs">
        <Sheet>
          {executions.length === 0 ? (
            <EmptyState title="No splits yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="table min-w-[720px]">
                <caption className="sr-only">Recent split runs</caption>
                <thead>
                  <tr><th scope="col">Reference</th><th scope="col">Date</th><th scope="col">Salary</th><th scope="col">To wallets</th><th scope="col">To beneficiaries</th><th scope="col">Left in salary</th><th scope="col">Status</th></tr>
                </thead>
                <tbody>
                  {executions.map((e) => (
                    <tr key={e.id}>
                      <td className="font-mono text-xs uppercase">{e.reference}</td>
                      <td className="whitespace-nowrap">{formatTableDate(e.createdAt)}</td>
                      <td className="tabular-nums">{formatMoney(e.salaryMinor, { trim: true })}</td>
                      <td className="tabular-nums">{formatMoney(e.toWalletsMinor, { trim: true })}</td>
                      <td className="tabular-nums">{formatMoney(e.toBeneficiariesMinor, { trim: true })}</td>
                      <td className="tabular-nums">{formatMoney(e.remainingMinor, { trim: true })}</td>
                      <td><StatusBadge status={e.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Sheet>
      </Section>

      {runs.rows.length > 0 && (
        <Section title="Admin Test Pay-ins" footer={<Link className="text-brand-500 hover:underline" href={`/admin/payins?user=${userId}`}>All runs for this user</Link>}>
          <Sheet>
            <ul className="divide-y divide-line">
              {runs.rows.map(({ run }) => (
                <li key={run.id}>
                  <Link href={`/admin/payins/${run.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-panel/60">
                    <span className="tabular-nums">{formatMoney(run.amountMinor, { trim: true })}</span>
                    <span className="text-muted">{formatTableDate(run.createdAt)}</span>
                    <RunResultBadge result={run.result} />
                  </Link>
                </li>
              ))}
            </ul>
          </Sheet>
        </Section>
      )}
    </>
  );
}

function WalletsTab({ wallets }: { wallets: Awaited<ReturnType<typeof getWallets>> }) {
  return (
    <Section title="Wallets">
      {wallets.length === 0 ? (
        <Sheet><EmptyState title="No wallets" /></Sheet>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {wallets.map((wallet) => (
            <li key={wallet.id} className="rounded-md p-4" style={walletTint(wallet.accentColor)}>
              <div className="flex items-start justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2.5">
                  <WalletTile accent={wallet.accentColor} category={wallet.category} size={36} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{wallet.name}</span>
                    <span className="block text-xs text-muted">{wallet.category}</span>
                  </span>
                </span>
                <span className="text-lg tabular-nums">{formatMoney(wallet.balanceMinor, { trim: true })}</span>
              </div>
              <div className="mt-4">
                {wallet.targetMinor ? (
                  <>
                    <p className="mb-1.5 text-xs text-muted">Target {formatMoney(wallet.targetMinor, { trim: true })}</p>
                    <ProgressBar value={wallet.balanceMinor} max={wallet.targetMinor} label={`${wallet.name} progress`} />
                  </>
                ) : (
                  <p className="text-xs text-muted">No target</p>
                )}
              </div>
              <p className="mt-3 text-xs text-muted">Created {formatDate(wallet.createdAt)} · {wallet.rule ? `Rule: ${describeRule(wallet.rule)} (${wallet.rule.status})` : "No split rule"}</p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function BeneficiariesTab({ beneficiaries }: { beneficiaries: Awaited<ReturnType<typeof getBeneficiaries>> }) {
  return (
    <Section title="All Beneficiaries">
      <Sheet>
        {beneficiaries.length === 0 ? (
          <EmptyState title="No beneficiaries" />
        ) : (
          <div className="overflow-x-auto">
            <table className="table min-w-[720px]">
              <caption className="sr-only">Beneficiaries</caption>
              <thead>
                <tr><th scope="col">Beneficiary</th><th scope="col">Bank Name</th><th scope="col">Account Number</th><th scope="col">Category</th><th scope="col">Split Rule</th><th scope="col">Date Added</th></tr>
              </thead>
              <tbody>
                {beneficiaries.map((b) => (
                  <tr key={b.id}>
                    <td><span className="block">{b.name}</span><span className="block text-xs text-muted">{b.accountName}</span></td>
                    <td>{b.bankName}</td>
                    <td className="tabular-nums">{maskAccount(b.accountNumber)}</td>
                    <td><span className="inline-block rounded-[8px] border border-line bg-panel px-2.5 py-1 text-xs">{b.category}</span></td>
                    <td>{b.rule ? <span className="flex items-center gap-2">{describeRule(b.rule)} <StatusBadge status={b.rule.status} /></span> : <span className="text-xs text-muted">None</span>}</td>
                    <td className="whitespace-nowrap">{formatDate(b.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Sheet>
    </Section>
  );
}

async function ProfileTab({ userId, user, account }: { userId: string; user: NonNullable<Awaited<ReturnType<typeof getAdminUser>>>["user"]; account: NonNullable<Awaited<ReturnType<typeof getAdminUser>>>["account"] }) {
  const kyc = await getLatestKycAttempt(userId);
  const check = (label: string, ok: boolean | null | undefined, detail?: string) => (
    <li className="flex items-center justify-between gap-3 py-3">
      <span>
        <span className="block text-sm">{label}</span>
        {detail && <span className="block text-xs text-muted">{detail}</span>}
      </span>
      {ok === true ? <Badge tone="good">Approved</Badge> : ok === false ? <Badge tone="bad">Failed</Badge> : <Badge tone="neutral">Not done</Badge>}
    </li>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_1fr]">
      <Section title="Account Details">
        <Sheet className="p-4">
          {account?.status === "active" && account.accountNumber ? (
            <>
              <p className="text-[11px] text-muted">Account Number:</p>
              <p className="mt-1 text-[26px] leading-9 tabular-nums">{account.accountNumber}</p>
              <DetailList items={[["Account name", account.accountName], ["Bank", account.bankName], ["Provider", account.provider]]} />
            </>
          ) : (
            <p className="text-sm text-muted">{account ? (account.status === "failed" ? `Setup failed: ${account.failureReason ?? "no reason given"}` : "Being set up.") : "No salary account yet. One is opened after verification."}</p>
          )}
        </Sheet>
        <h3 className="px-3 pt-2 text-sm font-normal">Other Details</h3>
        <Sheet className="px-4">
          <DetailList
            items={[
              ["Phone", user.phone ?? "—"],
              ["Employer", user.employer ?? "—"],
              ["Expected salary", user.expectedSalaryMinor ? formatMoney(user.expectedSalaryMinor, { trim: true }) : "—"],
              ["Email notifications", user.notifyEmail ? "On" : "Off"],
            ]}
          />
        </Sheet>
      </Section>
      <Section title="KYC Verification Checklist" tools={<StatusBadge status={user.kycStatus} />}>
        <Sheet className="px-4">
          {kyc ? (
            <ul className="divide-y divide-line">
              {check(`${kyc.idType.toUpperCase()} match`, kyc.status === "approved" ? true : kyc.status === "rejected" ? false : null, `ID ending ${kyc.idLast4} · submitted ${formatDate(kyc.createdAt)}`)}
              {check("Liveness check", kyc.livenessPassed)}
              {check("Selfie matches ID photo", kyc.selfieMatched)}
              {kyc.message && <li className="py-3 text-xs text-muted">Provider note: {kyc.message}</li>}
            </ul>
          ) : (
            <p className="py-4 text-sm text-muted">This user has not started verification.</p>
          )}
        </Sheet>
      </Section>
    </div>
  );
}
