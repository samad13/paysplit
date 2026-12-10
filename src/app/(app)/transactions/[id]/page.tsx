import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TransactionDetails } from "@/components/transaction-details";
import { Icon, PageHeader } from "@/components/ui";
import { getTransaction } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Transaction" };

/** Direct link to one transaction (from emails and notifications). The list shows the same details in a drawer. */
export default async function TransactionPage({ params }: PageProps<"/transactions/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const txn = /^[0-9a-f-]{36}$/.test(id) ? await getTransaction(user.id, id) : null;
  if (!txn) notFound();

  return (
    <>
      <PageHeader
        title="Transaction Details"
        crumbs={[["Dashboard", "/dashboard"], ["Transactions", "/transactions"], [txn.reference.toUpperCase()]]}
        actions={
          txn.status === "success" && (
            <Link className="btn btn-secondary h-12" href={`/receipts/${txn.id}`}>
              <Icon name="export" size={16} className="brightness-0" /> Export receipt
            </Link>
          )
        }
      />
      <div className="max-w-xl">
        <TransactionDetails txn={txn} />
      </div>
    </>
  );
}
