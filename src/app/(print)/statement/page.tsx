import type { Metadata } from "next";
import { STATUS_LABELS, TRANSACTION_TYPE_LABELS } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import { statementPeriod } from "@/lib/filters";
import { formatMoney } from "@/lib/money";
import { getStatementRows } from "@/server/queries";
import { requireUser } from "@/server/session";
import { salaryEffect, statementTotals } from "@/server/statement";

export const metadata: Metadata = { title: "Statement" };

export default async function StatementPage({ searchParams }: PageProps<"/statement">) {
  const user = await requireUser();
  const period = statementPeriod(await searchParams);
  const rows = await getStatementRows(user.id, period.fromDate, period.toDate);
  const totals = statementTotals(rows);

  return (
    <article>
      <p className="text-xl font-bold text-brand-700">PaySplit</p>
      <h1 className="mt-6 text-lg">Account statement</h1>
      <p className="text-sm text-muted">
        {user.firstName} {user.lastName} · {period.from} to {period.to}
      </p>

      <form method="get" className="no-print mt-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="from">From</label>
          <input id="from" type="date" name="from" defaultValue={period.from} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="to">To</label>
          <input id="to" type="date" name="to" defaultValue={period.to} className="input" />
        </div>
        <button className="btn btn-secondary">Update period</button>
      </form>

      <dl className="mt-6 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        {[
          ["Salary received", totals.salaryInMinor],
          ["To wallets", totals.toWalletsMinor],
          ["To beneficiaries", totals.toBeneficiariesMinor],
          ["Net change, salary account", totals.netSalaryAccountMinor],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg border border-line p-3">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="font-semibold tabular-nums">{formatMoney(value as number)}</dd>
          </div>
        ))}
      </dl>

      {rows.length === 0 ? (
        <p className="mt-8 text-sm text-muted">No transactions in this period.</p>
      ) : (
        <table className="table mt-6 text-xs">
          <caption className="sr-only">Transactions in this period, oldest first</caption>
          <thead>
            <tr><th scope="col">Date</th><th scope="col">Details</th><th scope="col">Status</th><th scope="col" className="text-right">Amount</th><th scope="col" className="text-right">Salary account</th></tr>
          </thead>
          <tbody>
            {rows.map((txn) => (
              <tr key={txn.id}>
                <td className="whitespace-nowrap">{formatDateTime(txn.createdAt)}</td>
                <td>
                  {txn.description}
                  <br />
                  <span className="text-muted">{TRANSACTION_TYPE_LABELS[txn.type]} · {txn.reference}</span>
                </td>
                <td>{STATUS_LABELS[txn.status]}</td>
                <td className="text-right tabular-nums">{formatMoney(txn.amountMinor)}</td>
                <td className="text-right tabular-nums">{salaryEffect(txn) === 0 ? "—" : formatMoney(salaryEffect(txn))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="mt-8 text-xs text-muted">
        Only successful transactions change a balance. Pending, failed and reversed items are listed for completeness. Sandbox environment: no real money moved.
      </p>
    </article>
  );
}
