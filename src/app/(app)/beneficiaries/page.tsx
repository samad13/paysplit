import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { maskAccount } from "@/lib/constants";
import { listBanks } from "@/server/banks";
import { getBeneficiaries } from "@/server/queries";
import { requireUser } from "@/server/session";
import { log } from "@/server/support";
import { BeneficiaryForm } from "./beneficiary-form";

export const metadata: Metadata = { title: "Beneficiaries" };

export default async function BeneficiariesPage() {
  const user = await requireUser();
  const [beneficiaries, banks] = await Promise.all([
    getBeneficiaries(user.id),
    // A provider outage should not take the whole page down.
    listBanks().catch((error) => {
      log("warn", "banks.unavailable", { error: String(error) });
      return null;
    }),
  ]);

  return (
    <>
      <PageHeader title="Beneficiaries" description="People and businesses you send part of your salary to. Add them once; your split rules do the rest." />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section aria-label="Your beneficiaries">
          {beneficiaries.length === 0 ? (
            <EmptyState title="No beneficiaries yet">Add someone you send money to regularly, like a parent, a sibling or your landlord.</EmptyState>
          ) : (
            <ul className="card divide-y divide-line p-0">
              {beneficiaries.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div>
                    <Link className="link" href={`/beneficiaries/${b.id}`}>{b.name}</Link>
                    <p className="text-xs text-muted">
                      {b.category} · {b.bankName} · {maskAccount(b.accountNumber)}
                    </p>
                  </div>
                  {b.rule ? <StatusBadge status={b.rule.status} /> : <span className="text-xs text-muted">No rule</span>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card h-fit" aria-labelledby="new-beneficiary">
          <h2 id="new-beneficiary" className="mb-4">New beneficiary</h2>
          {banks ? (
            <BeneficiaryForm banks={banks} />
          ) : (
            <p role="alert" className="text-sm text-muted">
              We could not load the list of banks from our payment provider, so beneficiaries cannot be added right now. Your existing beneficiaries are unaffected. Please reload in a few minutes.
            </p>
          )}
        </section>
      </div>
    </>
  );
}
