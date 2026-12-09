import Link from "next/link";
import { TRANSACTION_TYPE_LABELS } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { Transaction } from "@/server/db/schema";
import { StatusBadge } from "./ui";

/** Money arriving in the salary account is shown as +, money leaving it as -. */
const SIGN: Record<Transaction["type"], string> = { salary_in: "+", wallet_to_salary: "+", wallet_allocation: "−", beneficiary_transfer: "−" };

export function TransactionTable({ rows }: { rows: Transaction[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <caption className="sr-only">Transactions</caption>
        <thead>
          <tr>
            <th scope="col">Description</th>
            <th scope="col" className="hidden sm:table-cell">Date</th>
            <th scope="col">Status</th>
            <th scope="col" className="text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((txn) => (
            <tr key={txn.id}>
              <td>
                <Link href={`/transactions/${txn.id}`} className="link">
                  {txn.description}
                </Link>
                <p className="text-xs text-muted">
                  {TRANSACTION_TYPE_LABELS[txn.type]} · {txn.sourceLabel} → {txn.destinationLabel}
                  <span className="sm:hidden"> · {formatDateTime(txn.createdAt)}</span>
                </p>
              </td>
              <td className="hidden whitespace-nowrap text-muted sm:table-cell">{formatDateTime(txn.createdAt)}</td>
              <td>
                <StatusBadge status={txn.status} />
              </td>
              <td className="text-right font-medium whitespace-nowrap tabular-nums">
                {SIGN[txn.type]}
                {formatMoney(txn.amountMinor)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
