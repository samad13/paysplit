import type { Metadata } from "next";
import Link from "next/link";
import { createWallet } from "@/app/actions/destinations";
import { DestinationTabs, WalletTile, walletTint } from "@/components/destinations";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";
import { PlusIcon } from "@/components/icons";
import { TransactionTable } from "@/components/transaction-table";
import { EmptyState, FilterTabs, Modal, ModalActions, PageHeader, Pagination, Panel, ProgressBar, SearchBox, Section, Sheet, StatusBadge } from "@/components/ui";
import { WalletFields } from "@/components/wallet-fields";
import { formatShortDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getCategoryMap, getTransactions, getWallets } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Wallets" };

const FLOWS = {
  all: { label: "All", type: undefined },
  in: { label: "Money In", type: "wallet_allocation" },
  out: { label: "Money Out", type: "wallet_to_salary" },
} as const;
type Flow = keyof typeof FLOWS;
const PAGE = 10;

export default async function WalletsPage({ searchParams }: PageProps<"/wallets">) {
  const user = await requireUser();
  const query = await searchParams;
  const flow: Flow = typeof query.flow === "string" && query.flow in FLOWS ? (query.flow as Flow) : "all";
  const search = typeof query.q === "string" ? query.q.trim() : "";
  const page = Math.max(1, Number.parseInt(String(query.page ?? "1"), 10) || 1);

  const [wallets, activity, categories] = await Promise.all([
    getWallets(user.id),
    getTransactions(user.id, { scope: "wallets", type: FLOWS[flow].type, search: search || undefined }, page, PAGE),
    getCategoryMap(user.id),
  ]);

  const href = (changes: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    if (flow !== "all") params.set("flow", flow);
    if (search) params.set("q", search);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) params.delete(key);
      else params.set(key, value);
    }
    const text = params.toString();
    return text ? `/wallets?${text}` : "/wallets";
  };

  return (
    <>
      <PageHeader title="Destinations" crumbs={[["Dashboard", "/dashboard"], ["Destinations"]]} />

      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <DestinationTabs current="wallets" />
          <Link className="btn btn-primary h-10 px-3 text-sm font-normal" href={href({ new: "1", page: undefined })} scroll={false}>
            <PlusIcon size={16} /> Create Wallet
          </Link>
        </div>

        {wallets.length === 0 ? (
          <EmptyState title="No wallets yet" action={<Link className="btn btn-primary" href={href({ new: "1" })} scroll={false}>Create your first wallet</Link>}>
            Wallets hold the part of your salary you set aside. Create one, then add a rule to fill it from each salary.
          </EmptyState>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {wallets.map((wallet) => (
              <li key={wallet.id} className="flex flex-col rounded-md border border-line p-4" style={walletTint(wallet.accentColor)}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <WalletTile accent={wallet.accentColor} category={wallet.category} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-black">{wallet.name}</p>
                      <p className="text-xs text-muted">{wallet.category}</p>
                    </div>
                  </div>
                  <p className="text-xl text-ink tabular-nums">{formatMoney(wallet.balanceMinor, { trim: true })}</p>
                </div>

                <div className="mt-6 min-h-12">
                  {wallet.targetMinor ? (
                    <>
                      <div className="mb-1.5 flex justify-between text-[11px] text-muted">
                        <span>Target: {formatMoney(wallet.targetMinor, { trim: true })}</span>
                        <span className="text-ink">{Math.min(100, Math.floor((wallet.balanceMinor / wallet.targetMinor) * 100))}%</span>
                      </div>
                      <ProgressBar value={wallet.balanceMinor} max={wallet.targetMinor} label={`${wallet.name} progress to target`} showLabel={false} />
                    </>
                  ) : (
                    <p className="text-[11px] text-muted">No target set</p>
                  )}
                </div>

                <div className="mt-6 flex items-center justify-between gap-2 text-xs">
                  <span className="text-muted">Created: {formatShortDate(wallet.createdAt)}</span>
                  {wallet.rule ? <StatusBadge status={wallet.rule.status} /> : <span className="text-muted">No rule</span>}
                  <Link href={`/wallets/${wallet.id}`} className="font-medium text-ink hover:text-brand-500">
                    View wallet <span aria-hidden>→</span>
                    <span className="sr-only"> {wallet.name}</span>
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}

        <Section
          title="All Wallet Activity"
          tools={
            <>
              <SearchBox action="/wallets" defaultValue={search} keep={{ flow: flow === "all" ? undefined : flow }} label="Search wallet activity" />
              <FilterTabs label="Filter wallet activity" items={(Object.keys(FLOWS) as Flow[]).map((key) => ({ label: FLOWS[key].label, href: href({ flow: key === "all" ? undefined : key, page: undefined }), active: key === flow }))} />
            </>
          }
          footer={
            activity.total > 0 && (
              <>
                <p className="text-gray-600">Showing {activity.rows.length} of {activity.total.toLocaleString("en-NG")} activity entries</p>
                <Pagination page={page} pages={activity.pages} hrefFor={(n) => href({ page: String(n) })} />
              </>
            )
          }
        >
          {activity.rows.length === 0 ? (
            <EmptyState title={search || flow !== "all" ? "No matching activity" : "No wallet activity yet"}>Allocations into your wallets and moves back to salary appear here.</EmptyState>
          ) : (
            <Sheet className="overflow-x-auto">
              <TransactionTable rows={activity.rows} categories={categories} />
            </Sheet>
          )}
        </Section>
      </Panel>

      {query.new === "1" && (
        <Modal title="Create New Wallet" closeHref={href({ new: undefined })} size="lg">
          <ActionForm action={createWallet}>
            <WalletFields />
            <div className="mt-4"><FormMessage /></div>
            <ModalActions>
              <SubmitButton name="intent" value="save" variant="secondary">Save</SubmitButton>
              <SubmitButton name="intent" value="save_rule">Create Rule</SubmitButton>
            </ModalActions>
          </ActionForm>
        </Modal>
      )}
    </>
  );
}
