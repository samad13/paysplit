import type { Metadata } from "next";
import Link from "next/link";
import { createWallet } from "@/app/actions/destinations";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";
import { EmptyState, PageHeader, ProgressBar, StatusBadge } from "@/components/ui";
import { WalletFields } from "@/components/wallet-fields";
import { formatMoney } from "@/lib/money";
import { getWallets } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Wallets" };

export default async function WalletsPage() {
  const user = await requireUser();
  const wallets = await getWallets(user.id);

  return (
    <>
      <PageHeader title="Wallets" description="Wallets hold the part of your salary you set aside. They are filled by your split rules." />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section aria-label="Your wallets">
          {wallets.length === 0 ? (
            <EmptyState title="No wallets yet">Create your first wallet, then add a rule to fill it from each salary.</EmptyState>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {wallets.map((wallet) => (
                <li key={wallet.id} className="card">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link href={`/wallets/${wallet.id}`} className="link">{wallet.name}</Link>
                      <p className="text-xs text-muted">{wallet.category}</p>
                    </div>
                    {wallet.rule ? <StatusBadge status={wallet.rule.status} /> : <span className="text-xs text-muted">No rule</span>}
                  </div>
                  <p className="mt-3 text-xl font-semibold tabular-nums">{formatMoney(wallet.balanceMinor)}</p>
                  {wallet.targetMinor && (
                    <div className="mt-2">
                      <ProgressBar value={wallet.balanceMinor} max={wallet.targetMinor} label={`${wallet.name} progress to target`} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card h-fit" aria-labelledby="new-wallet">
          <h2 id="new-wallet">New wallet</h2>
          <ActionForm action={createWallet} className="mt-4 space-y-3">
            <WalletFields />
            <FormMessage />
            <div className="flex flex-col gap-2">
              <SubmitButton name="intent" value="save_rule">Save and create split rule</SubmitButton>
              <SubmitButton name="intent" value="save" variant="secondary">Save wallet</SubmitButton>
            </div>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
