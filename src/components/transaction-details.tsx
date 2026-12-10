import Link from "next/link";
import { retryTransfer } from "@/app/actions/split";
import { TRANSACTION_TYPE_LABELS } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { Transaction } from "@/server/db/schema";
import { ActionButton } from "./form";
import { DetailList, Notice, StatusBadge } from "./ui";

const DESTINATION_TYPE: Record<Transaction["type"], string> = {
  salary_in: "Salary account",
  wallet_allocation: "Wallet",
  beneficiary_transfer: "Beneficiary",
  wallet_to_salary: "Salary account",
};

/** "Transaction Details" from the design: the amount on top, then the facts. */
export function TransactionDetails({ txn }: { txn: Transaction }) {
  const open = txn.status === "pending" || txn.status === "retrying";
  return (
    <div className="space-y-4">
      <div className="rounded-md border border-line bg-surface">
        <div className="flex flex-col items-center gap-1 border-b border-line px-4 py-6 text-center">
          <p className="text-xs text-ink">{txn.type === "salary_in" ? "Total Received Amount" : "Total Disbursed Amount"}</p>
          <p className="text-[28px] font-semibold text-ink tabular-nums">{formatMoney(txn.amountMinor, { trim: true })}</p>
          <StatusBadge status={txn.status} />
        </div>
        <div className="px-4 py-1">
          <DetailList
            items={[
              ["Recipient / Destination", txn.destinationLabel],
              ["Destination Type", DESTINATION_TYPE[txn.type]],
              ["From", txn.sourceLabel],
              ["Type", TRANSACTION_TYPE_LABELS[txn.type]],
              ["Timestamp", formatDateTime(txn.createdAt)],
              ...(txn.settledAt ? ([["Completed", formatDateTime(txn.settledAt)]] as [string, string][]) : []),
              ["Fee", formatMoney(0)],
              ["Settlement Reference", <span key="r" className="font-mono text-xs uppercase">{txn.reference}</span>],
              ...(txn.providerReference ? ([["Provider reference", <span key="p" className="font-mono text-xs">{txn.providerReference}</span>]] as [string, React.ReactNode][]) : []),
              ...(txn.type === "beneficiary_transfer" ? ([["Attempt", String(txn.attempt)]] as [string, string][]) : []),
            ]}
          />
        </div>
      </div>

      {open && (
        <Notice title="Awaiting confirmation from the bank">
          {txn.failureReason ?? "The money is on hold and is not counted as sent. We update this as soon as the payment provider confirms the outcome."}
        </Notice>
      )}
      {txn.status === "failed" && (
        <Notice tone="bad" title="This transfer did not go through" action={txn.type === "beneficiary_transfer" ? <ActionButton action={retryTransfer} fields={{ id: txn.id }} variant="primary">Retry transfer</ActionButton> : undefined}>
          {txn.failureReason} The money is back in your salary account. You can retry, though we cannot promise the retry will succeed.
        </Notice>
      )}
      {txn.status === "reversed" && <Notice tone="bad" title="This transfer was reversed">The bank returned the money and it is back in your salary account.</Notice>}

      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {txn.executionId && <Link className="link" href={`/split/executions/${txn.executionId}`}>View the split</Link>}
        {txn.walletId && <Link className="link" href={`/wallets/${txn.walletId}`}>View wallet</Link>}
        {txn.beneficiaryId && <Link className="link" href={`/beneficiaries/${txn.beneficiaryId}`}>View beneficiary</Link>}
      </div>
    </div>
  );
}
