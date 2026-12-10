import type { Metadata } from "next";
import Link from "next/link";
import { TransactionDetails } from "@/components/transaction-details";
import { TransactionTable } from "@/components/transaction-table";
import { Drawer, EmptyState, FilterTabs, Icon, PageHeader, Pagination, Panel, SearchBox, Section, Sheet } from "@/components/ui";
import { STATUS_LABELS } from "@/lib/constants";
import { parseTransactionQuery } from "@/lib/filters";
import { getCategoryMap, getTransaction, getTransactions } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Transactions" };

const PAGE = 10;

export default async function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  const user = await requireUser();
  const query = await searchParams;
  const { raw, filters, page } = parseTransactionQuery(query);
  const viewId = typeof query.view === "string" && /^[0-9a-f-]{36}$/.test(query.view) ? query.view : null;
  const [{ rows, total, pages }, categories, viewing] = await Promise.all([
    getTransactions(user.id, filters, page, PAGE),
    getCategoryMap(user.id),
    viewId ? getTransaction(user.id, viewId) : null,
  ]);

  const params = new URLSearchParams(Object.entries(raw).filter(([key, value]) => value !== undefined && key !== "page").map(([key, value]) => [key, String(value)]));
  const withParams = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) next.delete(key);
      else next.set(key, value);
    }
    const text = next.toString();
    return text ? `/transactions?${text}` : "/transactions";
  };
  const period = new URLSearchParams([...params].filter(([key]) => key === "from" || key === "to"));
  const filtered = params.size > 0;
  const listHref = withParams({ page: page > 1 ? String(page) : undefined });

  return (
    <>
      <PageHeader
        title="Transactions"
        crumbs={[["Dashboard", "/dashboard"], ["Transactions"]]}
        actions={
          <>
            <Link className="btn btn-secondary h-12" href={`/statement?${period}`}>Statement (PDF)</Link>
            <a className="btn btn-primary h-12 px-4 font-normal" href={`/api/statements?${period}`}>
              <Icon name="export" size={16} className="brightness-0 invert" />
              Export Statement CSV
            </a>
          </>
        }
      />

      <Panel>
        <Section
          title="Transaction & Splits History"
          tools={
            <>
              <SearchBox action="/transactions" defaultValue={raw.q} keep={{ type: raw.type, status: raw.status, from: raw.from, to: raw.to, walletId: raw.walletId, beneficiaryId: raw.beneficiaryId }} />
              <FilterTabs
                label="Filter by destination"
                items={[
                  { label: "All", href: withParams({ type: undefined, page: undefined }), active: !raw.type },
                  { label: "Wallet", href: withParams({ type: "wallet_allocation", page: undefined }), active: raw.type === "wallet_allocation" },
                  { label: "Beneficiary", href: withParams({ type: "beneficiary_transfer", page: undefined }), active: raw.type === "beneficiary_transfer" },
                  { label: "Salary", href: withParams({ type: "salary_in", page: undefined }), active: raw.type === "salary_in" },
                ]}
              />
            </>
          }
          footer={
            <>
              <p className="text-gray-600">
                Showing {rows.length} of {total.toLocaleString("en-NG")} activity entr{total === 1 ? "y" : "ies"}
              </p>
              <Pagination page={page} pages={pages} hrefFor={(p) => withParams({ page: String(p) })} />
            </>
          }
        >
          <details className="group px-3 text-sm" open={Boolean(raw.status || raw.from || raw.to)}>
            <summary className="cursor-pointer text-brand-500 select-none">More filters</summary>
            <form method="get" action="/transactions" className="mt-3 grid gap-3 sm:grid-cols-4">
              {raw.q && <input type="hidden" name="q" value={raw.q} />}
              {raw.type && <input type="hidden" name="type" value={raw.type} />}
              {raw.walletId && <input type="hidden" name="walletId" value={raw.walletId} />}
              {raw.beneficiaryId && <input type="hidden" name="beneficiaryId" value={raw.beneficiaryId} />}
              <div>
                <label className="label" htmlFor="status">Status</label>
                <select id="status" name="status" className="input" defaultValue={raw.status ?? ""}>
                  <option value="">All statuses</option>
                  {["pending", "retrying", "success", "failed", "reversed"].map((value) => <option key={value} value={value}>{STATUS_LABELS[value]}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="from">From</label>
                <input id="from" name="from" type="date" className="input" defaultValue={raw.from} />
              </div>
              <div>
                <label className="label" htmlFor="to">To</label>
                <input id="to" name="to" type="date" className="input" defaultValue={raw.to} />
              </div>
              <div className="flex items-end gap-2">
                <button className="btn btn-primary h-12">Apply</button>
                {filtered && <Link className="btn btn-secondary h-12" href="/transactions">Clear</Link>}
              </div>
            </form>
          </details>

          {rows.length === 0 ? (
            <EmptyState title={filtered ? "No transactions match these filters" : "No transactions yet"} action={filtered ? <Link className="btn btn-secondary" href="/transactions">Clear filters</Link> : undefined}>
              {filtered ? "Try a wider date range or fewer filters." : "When salary arrives in your salary account, it and every split from it will appear here."}
            </EmptyState>
          ) : (
            <Sheet>
              <TransactionTable rows={rows} categories={categories} hrefFor={(txn) => withParams({ view: txn.id, page: page > 1 ? String(page) : undefined })} />
            </Sheet>
          )}
        </Section>
      </Panel>

      {viewing && (
        <Drawer
          title="Transaction Details"
          closeHref={listHref}
          footer={
            <div className="flex justify-end">
              {viewing.status === "success" ? (
                <Link href={`/receipts/${viewing.id}`} className="flex items-center gap-2 text-sm font-medium text-ink hover:text-brand-500">
                  <Icon name="export" size={16} className="brightness-0" /> Export receipt
                </Link>
              ) : (
                <span className="text-xs text-muted">A receipt is available once the transaction succeeds.</span>
              )}
            </div>
          }
        >
          <TransactionDetails txn={viewing} />
        </Drawer>
      )}
    </>
  );
}
