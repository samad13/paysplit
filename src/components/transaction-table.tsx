import Link from "next/link";
import { formatMoney } from "@/lib/money";
import { TIME_ZONE } from "@/lib/dates";
import type { Transaction } from "@/server/db/schema";
import { ChevronRightIcon, MoveIcon, SendIcon } from "./icons";
import { Icon, StatusBadge } from "./ui";

/** Money into the salary account is +, money out of it is -. */
const SIGN: Record<Transaction["type"], string> = { salary_in: "+", wallet_to_salary: "+", wallet_allocation: "-", beneficiary_transfer: "-" };
/** Design colours: wallet splits blue, transfers out red, money in green. */
const TONE: Record<Transaction["type"], string> = {
  salary_in: "text-positive",
  wallet_to_salary: "text-positive",
  wallet_allocation: "text-brand-500",
  beneficiary_transfer: "text-[#e5484d]",
};

const dateTime = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, month: "short", day: "numeric", year: "numeric" });
const time = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit" });
export const formatTableDate = (date: Date) => `${dateTime.format(date)} | ${time.format(date).replace(" ", "")}`;

export function TypeIcon({ type }: { type: Transaction["type"] }) {
  if (type === "wallet_allocation") {
    return (
      <span className="flex size-5 shrink-0 items-center justify-center rounded-[3px] bg-brand-500/5">
        <Icon name="split" size={14} />
      </span>
    );
  }
  const Glyph = type === "beneficiary_transfer" ? SendIcon : MoveIcon;
  return (
    <span className={`flex size-5 shrink-0 items-center justify-center rounded-[3px] ${type === "beneficiary_transfer" ? "bg-[#e5484d]/8 text-[#e5484d]" : "bg-positive/8 text-positive"}`}>
      <Glyph size={12} />
    </span>
  );
}

/** Category shown in the table: the wallet's or beneficiary's, else one from the type. */
export function categoryFor(txn: Transaction, categories: Record<string, string>) {
  return (txn.walletId && categories[txn.walletId]) || (txn.beneficiaryId && categories[txn.beneficiaryId]) || (txn.type === "salary_in" ? "Salary" : txn.type === "wallet_to_salary" ? "Moved back" : "Other");
}

export function TransactionTable({
  rows,
  categories = {},
  hrefFor = (txn) => `/transactions?view=${txn.id}`,
  showReference = true,
}: {
  rows: Transaction[];
  categories?: Record<string, string>;
  /** null: no details link (e.g. in the admin console). */
  hrefFor?: ((txn: Transaction) => string) | null;
  showReference?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="table min-w-[720px]">
        <caption className="sr-only">Transactions</caption>
        <thead>
          <tr>
            {showReference && <th scope="col">Reference</th>}
            <th scope="col">Destination</th>
            <th scope="col">Category</th>
            <th scope="col">Date</th>
            <th scope="col">Status</th>
            <th scope="col">Amount</th>
            <th scope="col"><span className="sr-only">Details</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((txn) => (
            <tr key={txn.id} className="hover:bg-panel/60">
              {showReference && <td className="font-mono text-xs whitespace-nowrap uppercase">{txn.reference}</td>}
              <td>
                <span className="flex items-center gap-3">
                  <TypeIcon type={txn.type} />
                  <span className="max-w-56 truncate">{txn.type === "salary_in" ? `Transfer from ${txn.sourceLabel}` : txn.type === "beneficiary_transfer" ? `Transfer to ${txn.destinationLabel}` : txn.type === "wallet_to_salary" ? `${txn.sourceLabel} to salary` : `${txn.destinationLabel} Wallet`}</span>
                </span>
              </td>
              <td>
                <span className="inline-block rounded-[8px] border border-line bg-panel px-2.5 py-1 text-xs whitespace-nowrap text-black">{categoryFor(txn, categories)}</span>
              </td>
              <td className="whitespace-nowrap">{formatTableDate(txn.createdAt)}</td>
              <td><StatusBadge status={txn.status} /></td>
              <td className={`font-medium whitespace-nowrap tabular-nums ${TONE[txn.type]}`}>
                {SIGN[txn.type]}
                {formatMoney(txn.amountMinor, { trim: true })}
              </td>
              <td className="w-10 pr-3 text-right">
                {hrefFor && (
                  <Link href={hrefFor(txn)} scroll={false} className="inline-flex rounded p-1 text-ink hover:bg-panel" aria-label={`Details for ${txn.description}`}>
                    <ChevronRightIcon size={16} />
                  </Link>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
