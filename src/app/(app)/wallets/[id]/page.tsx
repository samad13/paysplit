import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { archiveWallet, moveToSalary, updateWallet } from "@/app/actions/destinations";
import { ActionButton, ActionForm, Field, FormMessage, SubmitButton } from "@/components/form";
import { LinkedRule } from "@/components/rule-summary";
import { TransactionTable } from "@/components/transaction-table";
import { EmptyState, PageHeader, ProgressBar, Stat } from "@/components/ui";
import { WalletFields } from "@/components/wallet-fields";
import { formatMoney } from "@/lib/money";
import { getTransactions, getWallets } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Wallet" };

export default async function WalletPage({ params }: PageProps<"/wallets/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const wallet = (await getWallets(user.id)).find((w) => w.id === id);
  if (!wallet) notFound();

  const [activity, allocated, movedBack] = await Promise.all([
    getTransactions(user.id, { walletId: id }, 1, 8),
    getTransactions(user.id, { walletId: id, type: "wallet_allocation", status: "success" }, 1, 1000),
    getTransactions(user.id, { walletId: id, type: "wallet_to_salary", status: "success" }, 1, 1000),
  ]);
  const total = (rows: { amountMinor: number }[]) => rows.reduce((sum, row) => sum + row.amountMinor, 0);

  return (
    <>
      <PageHeader title={wallet.name} description={`${wallet.category}${wallet.description ? ` · ${wallet.description}` : ""}`} actions={<Link className="btn btn-secondary" href="/wallets">All wallets</Link>} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Available balance" value={formatMoney(wallet.balanceMinor)} />
        <Stat label="Total allocated" value={formatMoney(total(allocated.rows))} hint="From salary splits" />
        <Stat label="Moved back to salary" value={formatMoney(total(movedBack.rows))} />
      </div>

      {wallet.targetMinor && (
        <div className="card mt-4">
          <p className="mb-2 text-sm">
            Target: <strong>{formatMoney(wallet.targetMinor)}</strong> <span className="text-muted">(a goal only; it does not lock funds)</span>
          </p>
          <ProgressBar value={wallet.balanceMinor} max={wallet.targetMinor} label="Progress to target" />
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <LinkedRule rule={wallet.rule} createHref={`/split/rules/new?wallet=${wallet.id}`} />

        <section className="card" aria-labelledby="move-heading">
          <h2 id="move-heading">Move to salary account</h2>
          {user.kycStatus !== "approved" ? (
            <p className="mt-2 text-sm text-muted">Available once your identity is verified.</p>
          ) : wallet.balanceMinor === 0 ? (
            <p className="mt-2 text-sm text-muted">This wallet is empty, so there is nothing to move.</p>
          ) : (
            <ActionForm action={moveToSalary} className="mt-3 space-y-3" resetOnSuccess key={wallet.balanceMinor}>
              <input type="hidden" name="walletId" value={wallet.id} />
              {/* A fresh key per rendered form: a double submit moves the money once. */}
              <input type="hidden" name="idempotencyKey" value={randomUUID()} />
              <Field label="Amount (₦)" name="amount" inputMode="decimal" required hint={`From ${wallet.name} to your salary account. No fee. Up to ${formatMoney(wallet.balanceMinor)}.`} />
              <FormMessage />
              <SubmitButton variant="secondary">Move to salary account</SubmitButton>
            </ActionForm>
          )}
        </section>
      </div>

      <section className="mt-8" aria-labelledby="activity">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="activity">Recent activity</h2>
          <Link className="link text-sm" href={`/transactions?walletId=${wallet.id}`}>Full history</Link>
        </div>
        {activity.rows.length === 0 ? <EmptyState title="No activity yet">Allocations into this wallet will show up here.</EmptyState> : <div className="card p-2"><TransactionTable rows={activity.rows} /></div>}
      </section>

      <section className="card mt-8 max-w-xl" aria-labelledby="edit">
        <h2 id="edit">Edit wallet</h2>
        <ActionForm action={updateWallet} className="mt-4 space-y-3">
          <input type="hidden" name="id" value={wallet.id} />
          <WalletFields wallet={wallet} />
          <FormMessage />
          <SubmitButton variant="secondary">Save changes</SubmitButton>
        </ActionForm>
        <div className="mt-6 border-t border-line pt-4">
          <p className="mb-2 text-sm text-muted">Deleting removes the wallet and its rule. Its past transactions are kept. The balance must be zero first.</p>
          <ActionButton action={archiveWallet} fields={{ id: wallet.id }} variant="danger" confirm={`Delete the wallet "${wallet.name}" and its rule?`}>
            Delete wallet
          </ActionButton>
        </div>
      </section>
    </>
  );
}
