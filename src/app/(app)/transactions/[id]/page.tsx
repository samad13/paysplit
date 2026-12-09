import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { retryTransfer } from "@/app/actions/split";
import { ActionButton } from "@/components/form";
import { DetailList, Notice, PageHeader, StatusBadge } from "@/components/ui";
import { TRANSACTION_TYPE_LABELS } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getTransaction } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Transaction" };

export default async function TransactionPage({ params }: PageProps<"/transactions/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const txn = /^[0-9a-f-]{36}$/.test(id) ? await getTransaction(user.id, id) : null;
  if (!txn) notFound();
  const open = txn.status === "pending" || txn.status === "retrying";

  return (
    <>
      <PageHeader
        title={formatMoney(txn.amountMinor)}
        description={txn.description}
        actions={
          <>
            <StatusBadge status={txn.status} />
            {txn.status === "success" && <Link className="btn btn-secondary btn-sm" href={`/receipts/${txn.id}`}>Receipt</Link>}
          </>
        }
      />

      <div className="max-w-2xl space-y-4">
        {open && (
          <Notice title="Awaiting confirmation from the bank">
            {txn.failureReason ?? "The money is on hold and is not counted as sent. We update this as soon as the payment provider confirms the outcome; nothing needs doing on your side."}
          </Notice>
        )}
        {txn.status === "failed" && (
          <Notice tone="bad" title="This transfer did not go through" action={txn.type === "beneficiary_transfer" ? <ActionButton action={retryTransfer} fields={{ id: txn.id }} variant="primary">Retry transfer</ActionButton> : undefined}>
            {txn.failureReason} The money is back in your salary account. You can retry, though we cannot promise the retry will succeed.
          </Notice>
        )}
        {txn.status === "reversed" && (
          <Notice tone="bad" title="This transfer was reversed">The bank returned the money and it is back in your salary account.</Notice>
        )}

        <div className="card">
          <DetailList
            items={[
              ["Reference", <span key="r" className="font-mono text-xs">{txn.reference}</span>],
              ["Type", TRANSACTION_TYPE_LABELS[txn.type]],
              ["Amount", formatMoney(txn.amountMinor)],
              ["Fee", formatMoney(0)],
              ["Status", <StatusBadge key="s" status={txn.status} />],
              ["From", txn.sourceLabel],
              ["To", txn.destinationLabel],
              ["Created", formatDateTime(txn.createdAt)],
              ...(txn.settledAt ? ([["Completed", formatDateTime(txn.settledAt)]] as [string, string][]) : []),
              ...(txn.type === "beneficiary_transfer" ? ([["Attempt", String(txn.attempt)]] as [string, string][]) : []),
              ...(txn.providerReference ? ([["Provider reference", <span key="p" className="font-mono text-xs">{txn.providerReference}</span>]] as [string, React.ReactNode][]) : []),
            ]}
          />
        </div>

        <div className="flex flex-wrap gap-4 text-sm">
          {txn.executionId && <Link className="link" href={`/split/executions/${txn.executionId}`}>View the split this belongs to</Link>}
          {txn.walletId && <Link className="link" href={`/wallets/${txn.walletId}`}>View wallet</Link>}
          {txn.beneficiaryId && <Link className="link" href={`/beneficiaries/${txn.beneficiaryId}`}>View beneficiary</Link>}
          <Link className="link" href="/transactions">All transactions</Link>
        </div>
      </div>
    </>
  );
}
