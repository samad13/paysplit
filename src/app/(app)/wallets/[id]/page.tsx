import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { archiveWallet, moveToSalary, updateWallet } from "@/app/actions/destinations";
import { LinkedRuleCard, WalletTile } from "@/components/destinations";
import { ActionButton, ActionForm, Field, FormMessage, SubmitButton } from "@/components/form";
import { ArrowLeftIcon, MoveIcon, PencilIcon } from "@/components/icons";
import { TransactionTable } from "@/components/transaction-table";
import { EmptyState, FilterTabs, MetricCard, Modal, ModalActions, PageHeader, Pagination, Panel, ProgressBar, SearchBox, Section, Sheet } from "@/components/ui";
import { WalletFields } from "@/components/wallet-fields";
import { formatMoney } from "@/lib/money";
import { getCategoryMap, getTransactions, getWallets } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Wallet" };

const FLOWS = {
  all: { label: "All", type: undefined },
  allocated: { label: "Allocated", type: "wallet_allocation" },
  moved: { label: "Moved", type: "wallet_to_salary" },
} as const;
type Flow = keyof typeof FLOWS;
const PAGE = 10;

export default async function WalletPage({ params, searchParams }: PageProps<"/wallets/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;
  const wallet = (await getWallets(user.id)).find((w) => w.id === id);
  if (!wallet) notFound();

  const flow: Flow = typeof query.flow === "string" && query.flow in FLOWS ? (query.flow as Flow) : "all";
  const search = typeof query.q === "string" ? query.q.trim() : "";
  const page = Math.max(1, Number.parseInt(String(query.page ?? "1"), 10) || 1);

  const [activity, allocated, movedBack, categories] = await Promise.all([
    getTransactions(user.id, { walletId: id, type: FLOWS[flow].type, search: search || undefined }, page, PAGE),
    getTransactions(user.id, { walletId: id, type: "wallet_allocation", status: "success" }, 1, 1000),
    getTransactions(user.id, { walletId: id, type: "wallet_to_salary", status: "success" }, 1, 1000),
    getCategoryMap(user.id),
  ]);
  const total = (rows: { amountMinor: number }[]) => rows.reduce((sum, row) => sum + row.amountMinor, 0);
  const verified = user.kycStatus === "approved";

  const base = `/wallets/${wallet.id}`;
  const href = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    if (flow !== "all") next.set("flow", flow);
    if (search) next.set("q", search);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) next.delete(key);
      else next.set(key, value);
    }
    const text = next.toString();
    return text ? `${base}?${text}` : base;
  };
  const closeHref = href({});
  const percent = wallet.targetMinor ? Math.min(100, Math.floor((wallet.balanceMinor / wallet.targetMinor) * 100)) : 0;

  return (
    <>
      <PageHeader title="Destinations" crumbs={[["Dashboard", "/dashboard"], ["Destinations", "/wallets"], [wallet.name]]} />

      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 px-2 pt-1">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/wallets" aria-label="Back to wallets" className="rounded-full p-1 hover:bg-panel">
              <ArrowLeftIcon size={18} />
            </Link>
            <WalletTile accent={wallet.accentColor} category={wallet.category} size={28} />
            <h2 className="truncate text-base font-normal">{wallet.name}</h2>
          </div>
          <div className="flex gap-2">
            <Link href={href({ edit: "1" })} scroll={false} className="btn btn-secondary h-10 px-3 text-sm font-normal">
              <PencilIcon size={16} /> Edit Wallet
            </Link>
            <Link href={href({ move: "1" })} scroll={false} className="btn btn-primary h-10 px-3 text-sm font-normal">
              <MoveIcon size={16} /> Move
            </Link>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard title="Available Balance" value={formatMoney(wallet.balanceMinor, { trim: true })} footer="Available in wallet" />
          <MetricCard title="Total Allocated" value={formatMoney(total(allocated.rows), { trim: true })} footer="Cumulative salary split" />
          <MetricCard title="Total Moved back" value={formatMoney(total(movedBack.rows), { trim: true })} footer="Transferred to main salary" />
          <MetricCard title="Goal Progress Target" value={wallet.targetMinor ? `${percent}%` : "No target"}>
            {wallet.targetMinor ? (
              <div className="mt-2">
                <p className="mb-1.5 text-[11px] text-muted">Target: {formatMoney(wallet.targetMinor, { trim: true })}</p>
                <ProgressBar value={wallet.balanceMinor} max={wallet.targetMinor} label="Progress to target" showLabel={false} />
              </div>
            ) : (
              <Link href={href({ edit: "1" })} scroll={false} className="text-xs text-brand-600 hover:underline">Set a target</Link>
            )}
          </MetricCard>
        </div>

        <LinkedRuleCard rule={wallet.rule} createHref={`/split?rule=new&wallet=${wallet.id}`} />

        <Section
          title="Wallet Transaction History"
          tools={
            <>
              <SearchBox action={base} defaultValue={search} keep={{ flow: flow === "all" ? undefined : flow }} label="Search this wallet's history" />
              <FilterTabs label="Filter wallet history" items={(Object.keys(FLOWS) as Flow[]).map((key) => ({ label: FLOWS[key].label, href: href({ flow: key === "all" ? undefined : key, page: undefined }), active: key === flow }))} />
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
            <EmptyState title={search || flow !== "all" ? "No matching activity" : "No activity yet"}>Allocations into this wallet will show up here.</EmptyState>
          ) : (
            <Sheet className="overflow-x-auto">
              <TransactionTable rows={activity.rows} categories={categories} />
            </Sheet>
          )}
        </Section>
      </Panel>

      {query.edit === "1" && (
        <Modal title="Edit Wallet" closeHref={closeHref} size="lg">
          <ActionForm action={updateWallet}>
            <input type="hidden" name="id" value={wallet.id} />
            <input type="hidden" name="returnTo" value={closeHref} />
            <WalletFields wallet={wallet} />
            <div className="mt-4"><FormMessage /></div>
            <ModalActions>
              <Link href={closeHref} scroll={false} className="btn btn-secondary">Cancel</Link>
              <SubmitButton>Save changes</SubmitButton>
            </ModalActions>
          </ActionForm>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-sm bg-bad-bg px-4 py-3">
            <p className="text-xs text-[#7d2f2f]">Deleting removes the wallet and its rule. Past transactions are kept. The balance must be zero first.</p>
            <ActionButton action={archiveWallet} fields={{ id: wallet.id }} variant="danger" confirm={`Delete the wallet "${wallet.name}" and its rule?`}>
              Delete wallet
            </ActionButton>
          </div>
        </Modal>
      )}

      {query.move === "1" && (
        <Modal title="Move to Salary Account" description={`From ${wallet.name} to your salary account. No fee.`} closeHref={closeHref} size="sm">
          {!verified ? (
            <p className="text-center text-sm text-muted">Moving money is available once your identity is verified.</p>
          ) : wallet.balanceMinor === 0 ? (
            <p className="text-center text-sm text-muted">This wallet is empty, so there is nothing to move.</p>
          ) : (
            <ActionForm action={moveToSalary} resetOnSuccess key={wallet.balanceMinor}>
              <input type="hidden" name="walletId" value={wallet.id} />
              {/* A fresh key per rendered form: a double submit moves the money once. */}
              <input type="hidden" name="idempotencyKey" value={randomUUID()} />
              <Field label="Amount (₦)" name="amount" inputMode="decimal" placeholder="e.g 50,000" required hint={`Available: ${formatMoney(wallet.balanceMinor)}`} />
              <div className="mt-3"><FormMessage /></div>
              <ModalActions>
                <Link href={closeHref} scroll={false} className="btn btn-secondary">Close</Link>
                <SubmitButton>Move money</SubmitButton>
              </ModalActions>
            </ActionForm>
          )}
        </Modal>
      )}
    </>
  );
}
