import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DetailList } from "@/components/ui";
import { TRANSACTION_TYPE_LABELS } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getTransaction } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Receipt" };

export default async function ReceiptPage({ params }: PageProps<"/receipts/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const txn = /^[0-9a-f-]{36}$/.test(id) ? await getTransaction(user.id, id) : null;
  // Receipts exist only for money that has definitely moved.
  if (!txn || txn.status !== "success") notFound();

  return (
    <article>
      <p className="text-xl font-bold text-brand-700">PaySplit</p>
      <h1 className="mt-6 text-lg">Transaction receipt</h1>
      <p className="mt-4 text-3xl font-semibold tabular-nums">{formatMoney(txn.amountMinor)}</p>
      <p className="text-sm text-muted">{txn.description}</p>
      <div className="mt-6">
        <DetailList
          items={[
            ["Status", "Successful"],
            ["Type", TRANSACTION_TYPE_LABELS[txn.type]],
            ["From", txn.sourceLabel],
            ["To", txn.destinationLabel],
            ["Date", formatDateTime(txn.settledAt ?? txn.createdAt)],
            ["Reference", txn.reference],
            ["Account holder", `${user.firstName} ${user.lastName}`],
          ]}
        />
      </div>
      <p className="mt-8 text-xs text-muted">Generated from PaySplit&apos;s ledger. Sandbox environment: this is a test transaction and no real money moved.</p>
    </article>
  );
}
