import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { archiveBeneficiary, updateBeneficiary } from "@/app/actions/destinations";
import { Reveal } from "@/components/client-bits";
import { ActionButton, ActionForm, Field, FormMessage, SelectField, SubmitButton } from "@/components/form";
import { LinkedRule } from "@/components/rule-summary";
import { TransactionTable } from "@/components/transaction-table";
import { DetailList, EmptyState, PageHeader } from "@/components/ui";
import { BENEFICIARY_CATEGORIES, maskAccount } from "@/lib/constants";
import { formatDate } from "@/lib/dates";
import { getBeneficiaries, getTransactions } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Beneficiary" };

export default async function BeneficiaryPage({ params }: PageProps<"/beneficiaries/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const beneficiary = (await getBeneficiaries(user.id)).find((b) => b.id === id);
  if (!beneficiary) notFound();
  const transfers = await getTransactions(user.id, { beneficiaryId: id }, 1, 8);

  return (
    <>
      <PageHeader title={beneficiary.name} description={beneficiary.category} actions={<Link className="btn btn-secondary" href="/beneficiaries">All beneficiaries</Link>} />

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card" aria-labelledby="details">
          <h2 id="details">Payment details</h2>
          <DetailList
            items={[
              ["Account name", beneficiary.accountName],
              ["Bank", beneficiary.bankName],
              ["Account number", <Reveal key="n" masked={maskAccount(beneficiary.accountNumber)} value={beneficiary.accountNumber} />],
              ["Narration", beneficiary.narration ?? "None"],
              ["Added", formatDate(beneficiary.createdAt)],
            ]}
          />
        </section>
        <LinkedRule rule={beneficiary.rule} createHref={`/split/rules/new?beneficiary=${beneficiary.id}`} />
      </div>

      <section className="mt-8" aria-labelledby="transfers">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="transfers">Recent transfers</h2>
          <Link className="link text-sm" href={`/transactions?beneficiaryId=${beneficiary.id}`}>Full history</Link>
        </div>
        {transfers.rows.length === 0 ? <EmptyState title="No transfers yet">Money sent to {beneficiary.name} will be listed here.</EmptyState> : <div className="card p-2"><TransactionTable rows={transfers.rows} /></div>}
      </section>

      <section className="card mt-8 max-w-xl" aria-labelledby="edit">
        <h2 id="edit">Edit beneficiary</h2>
        <ActionForm action={updateBeneficiary} className="mt-4 space-y-3">
          <input type="hidden" name="id" value={beneficiary.id} />
          <Field label="Beneficiary name" name="name" defaultValue={beneficiary.name} maxLength={60} required />
          <SelectField label="Category" name="category" defaultValue={beneficiary.category} required>
            {BENEFICIARY_CATEGORIES.map((category) => (
              <option key={category}>{category}</option>
            ))}
          </SelectField>
          <Field label="Narration (optional)" name="narration" defaultValue={beneficiary.narration ?? ""} maxLength={80} />
          <p className="hint">Bank details cannot be edited. To pay a different account, add a new beneficiary so the account is checked again.</p>
          <FormMessage />
          <SubmitButton variant="secondary">Save changes</SubmitButton>
        </ActionForm>
        <div className="mt-6 border-t border-line pt-4">
          <p className="mb-2 text-sm text-muted">Removing a beneficiary also removes their rule. Past transfers stay in your history.</p>
          <ActionButton action={archiveBeneficiary} fields={{ id: beneficiary.id }} variant="danger" confirm={`Remove ${beneficiary.name} and their rule?`}>
            Remove beneficiary
          </ActionButton>
        </div>
      </section>
    </>
  );
}
