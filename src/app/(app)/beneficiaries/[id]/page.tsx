import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { archiveBeneficiary, updateBeneficiary } from "@/app/actions/destinations";
import { CopyButton, Reveal } from "@/components/client-bits";
import { LinkedRuleCard } from "@/components/destinations";
import { ActionButton, ActionForm, Field, FormMessage, SelectField, SubmitButton } from "@/components/form";
import { ArrowLeftIcon, PencilIcon, TrashIcon } from "@/components/icons";
import { TransactionTable } from "@/components/transaction-table";
import { EmptyState, MetricCard, Modal, ModalActions, PageHeader, Pagination, Panel, Section, Sheet } from "@/components/ui";
import { BENEFICIARY_CATEGORIES, maskAccount } from "@/lib/constants";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { getBeneficiaries, getCategoryMap, getTransactions } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Beneficiary" };
const PAGE = 10;

export default async function BeneficiaryPage({ params, searchParams }: PageProps<"/beneficiaries/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;
  const beneficiary = (await getBeneficiaries(user.id)).find((b) => b.id === id);
  if (!beneficiary) notFound();
  const page = Math.max(1, Number.parseInt(String(query.page ?? "1"), 10) || 1);

  const [transfers, sent, categories] = await Promise.all([
    getTransactions(user.id, { beneficiaryId: id }, page, PAGE),
    getTransactions(user.id, { beneficiaryId: id, status: "success" }, 1, 1000),
    getCategoryMap(user.id),
  ]);
  const totalSent = sent.rows.reduce((sum, row) => sum + row.amountMinor, 0);
  const base = `/beneficiaries/${beneficiary.id}`;

  const detail = (label: string, value: React.ReactNode) => (
    <div>
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium wrap-break-word">{value}</dd>
    </div>
  );

  return (
    <>
      <PageHeader title="Destinations" crumbs={[["Dashboard", "/dashboard"], ["Destinations", "/beneficiaries"], [beneficiary.name]]} />

      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 px-2 pt-1">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/beneficiaries" aria-label="Back to beneficiaries" className="rounded-full p-1 hover:bg-panel">
              <ArrowLeftIcon size={18} />
            </Link>
            <h2 className="truncate text-base font-normal">{beneficiary.name}</h2>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <Link href={`${base}?edit=1`} scroll={false} className="btn btn-secondary h-10 px-3 text-sm font-normal">
              <PencilIcon size={16} /> Edit Beneficiary
            </Link>
            <ActionButton
              action={archiveBeneficiary}
              fields={{ id: beneficiary.id }}
              variant="danger"
              small={false}
              confirm={`Remove ${beneficiary.name}?${beneficiary.rule ? " Their split rule will be removed too, so they won't be paid from future salaries." : ""} Past transfers stay in your history.`}
            >
              <TrashIcon size={16} /> Remove Beneficiary
            </ActionButton>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_1fr]">
          <div className="flex flex-col gap-4">
            <MetricCard title="Total Allocated" value={formatMoney(totalSent, { trim: true })} footer="Cumulative salary split" />
            <LinkedRuleCard rule={beneficiary.rule} createHref={`/split?rule=new&beneficiary=${beneficiary.id}`} />

            <section aria-label="Account details" className="rounded-md border border-line bg-surface p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] text-muted">Account Number</p>
                  <p className="mt-1">
                    <Reveal masked={maskAccount(beneficiary.accountNumber)} value={beneficiary.accountNumber} label="account number" className="text-[26px] leading-9" />
                  </p>
                </div>
                <CopyButton value={beneficiary.accountNumber} label="Copy account number" iconOnly />
              </div>
              <dl className="mt-3 space-y-3">
                {detail("Account Name", beneficiary.accountName)}
                {detail("Bank Name", beneficiary.bankName)}
                {detail("Category", beneficiary.category)}
                {detail("Narration", beneficiary.narration ?? "None")}
                {detail("Date Added", formatDate(beneficiary.createdAt))}
              </dl>
            </section>
          </div>

          <Section
            title="Transfer History"
            footer={
              transfers.total > 0 && (
                <>
                  <p className="text-gray-600">Showing {transfers.rows.length} of {transfers.total.toLocaleString("en-NG")} transfers</p>
                  <Pagination page={page} pages={transfers.pages} hrefFor={(n) => `${base}?page=${n}`} />
                </>
              )
            }
          >
            {transfers.rows.length === 0 ? (
              <EmptyState title="No transfers yet">Money sent to {beneficiary.name} will be listed here.</EmptyState>
            ) : (
              <Sheet className="overflow-x-auto">
                <TransactionTable rows={transfers.rows} categories={categories} />
              </Sheet>
            )}
          </Section>
        </div>
      </Panel>

      {query.edit === "1" && (
        <Modal title="Edit Beneficiary" closeHref={base} size="md">
          <ActionForm action={updateBeneficiary} className="space-y-4">
            <input type="hidden" name="id" value={beneficiary.id} />
            <input type="hidden" name="returnTo" value={base} />
            <Field label="Display Name" name="name" defaultValue={beneficiary.name} maxLength={60} required />
            <SelectField label="Select Category" name="category" defaultValue={beneficiary.category} required>
              {BENEFICIARY_CATEGORIES.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </SelectField>
            <Field label="Payment Narration (optional)" name="narration" defaultValue={beneficiary.narration ?? ""} maxLength={80} />
            <p className="hint">Bank details cannot be edited. To pay a different account, add a new beneficiary so the account is checked again.</p>
            <FormMessage />
            <ModalActions>
              <Link href={base} scroll={false} className="btn btn-secondary">Cancel</Link>
              <SubmitButton>Save changes</SubmitButton>
            </ModalActions>
          </ActionForm>
        </Modal>
      )}
    </>
  );
}
