import type { Metadata } from "next";
import Link from "next/link";
import { TransactionTable } from "@/components/transaction-table";
import { EmptyState, PageHeader, Pagination } from "@/components/ui";
import { STATUS_LABELS, TRANSACTION_TYPE_LABELS } from "@/lib/constants";
import { parseTransactionQuery } from "@/lib/filters";
import { getTransactions } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Transactions" };

export default async function TransactionsPage({ searchParams }: PageProps<"/transactions">) {
  const user = await requireUser();
  const { raw, filters, page } = parseTransactionQuery(await searchParams);
  const { rows, total, pages } = await getTransactions(user.id, filters, page);

  const params = new URLSearchParams(Object.entries(raw).filter(([key, value]) => value !== undefined && key !== "page").map(([key, value]) => [key, String(value)]));
  const filtered = params.size > 0;
  const period = new URLSearchParams([...params].filter(([key]) => key === "from" || key === "to"));

  return (
    <>
      <PageHeader
        title="Transactions"
        description="Every movement of your money: salary in, allocations to wallets, transfers out and moves back."
        actions={
          <>
            <a className="btn btn-secondary" href={`/api/statements?${period}`}>Download CSV</a>
            <Link className="btn btn-secondary" href={`/statement?${period}`}>Statement (PDF)</Link>
          </>
        }
      />

      <form method="get" className="card mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6" role="search" aria-label="Filter transactions">
        {raw.walletId && <input type="hidden" name="walletId" value={raw.walletId} />}
        {raw.beneficiaryId && <input type="hidden" name="beneficiaryId" value={raw.beneficiaryId} />}
        <div className="lg:col-span-2">
          <label className="label" htmlFor="q">Search</label>
          <input id="q" name="q" type="search" className="input" defaultValue={raw.q} placeholder="Description or reference" />
        </div>
        <div>
          <label className="label" htmlFor="type">Type</label>
          <select id="type" name="type" className="input" defaultValue={raw.type ?? ""}>
            <option value="">All types</option>
            {Object.entries(TRANSACTION_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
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
        <div className="flex gap-2 sm:col-span-2 lg:col-span-6">
          <button className="btn btn-primary btn-sm">Apply filters</button>
          {filtered && <Link className="btn btn-secondary btn-sm" href="/transactions">Clear</Link>}
          <p className="ml-auto self-center text-xs text-muted" role="status">{total} transaction{total === 1 ? "" : "s"}</p>
        </div>
      </form>

      {rows.length === 0 ? (
        <EmptyState title={filtered ? "No transactions match these filters" : "No transactions yet"} action={filtered ? <Link className="btn btn-secondary" href="/transactions">Clear filters</Link> : undefined}>
          {filtered ? "Try a wider date range or fewer filters." : "When salary arrives in your salary account, it and every split from it will appear here."}
        </EmptyState>
      ) : (
        <div className="card p-2">
          <TransactionTable rows={rows} />
        </div>
      )}
      <Pagination page={page} pages={pages} hrefFor={(p) => `/transactions?${new URLSearchParams([...params, ["page", String(p)]])}`} />
    </>
  );
}
