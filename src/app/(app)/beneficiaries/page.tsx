import type { Metadata } from "next";
import Link from "next/link";
import { archiveBeneficiary } from "@/app/actions/destinations";
import { DestinationTabs } from "@/components/destinations";
import { IconActionButton } from "@/components/form";
import { EyeIcon, PencilIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { EmptyState, FilterTabs, Modal, PageHeader, Panel, SearchBox, Section, Sheet } from "@/components/ui";
import { maskAccount } from "@/lib/constants";
import { formatCalendarDate, nextSalaryDate } from "@/lib/dates";
import { listBanks } from "@/server/banks";
import { getBeneficiaries } from "@/server/queries";
import { requireUser } from "@/server/session";
import { log } from "@/server/support";
import { BeneficiaryForm } from "./beneficiary-form";

export const metadata: Metadata = { title: "Beneficiaries" };

const FILTERS = ["all", "active", "paused"] as const;

export default async function BeneficiariesPage({ searchParams }: PageProps<"/beneficiaries">) {
  const user = await requireUser();
  const query = await searchParams;
  const filter = FILTERS.find((f) => f === query.status) ?? "all";
  const search = typeof query.q === "string" ? query.q.trim() : "";
  const adding = query.new === "1";

  const [beneficiaries, banks] = await Promise.all([
    getBeneficiaries(user.id),
    adding
      ? // A provider outage should not take the whole page down.
        listBanks().catch((error) => {
          log("warn", "banks.unavailable", { error: String(error) });
          return null;
        })
      : null,
  ]);

  const needle = search.toLowerCase();
  const shown = beneficiaries.filter(
    (b) =>
      (filter === "all" || (filter === "active" ? b.rule?.status === "active" : b.rule?.status !== "active")) &&
      (!needle || [b.name, b.accountName, b.bankName, b.category].some((text) => text.toLowerCase().includes(needle))),
  );
  const nextSplit = user.salaryDay ? formatCalendarDate(nextSalaryDate(user.salaryDay)) : null;

  const href = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    if (filter !== "all") next.set("status", filter);
    if (search) next.set("q", search);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) next.delete(key);
      else next.set(key, value);
    }
    const text = next.toString();
    return text ? `/beneficiaries?${text}` : "/beneficiaries";
  };

  return (
    <>
      <PageHeader title="Destinations" crumbs={[["Dashboard", "/dashboard"], ["Destinations"]]} />

      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <DestinationTabs current="beneficiaries" />
          <Link className="btn btn-primary h-10 px-3 text-sm font-normal" href={href({ new: "1" })} scroll={false}>
            <PlusIcon size={16} /> Add beneficiary
          </Link>
        </div>

        <Section
          title="All Beneficiary"
          tools={
            <>
              <SearchBox action="/beneficiaries" defaultValue={search} keep={{ status: filter === "all" ? undefined : filter }} label="Search beneficiaries" />
              <FilterTabs label="Filter beneficiaries" items={FILTERS.map((f) => ({ label: f[0].toUpperCase() + f.slice(1), href: href({ status: f === "all" ? undefined : f }), active: f === filter }))} />
            </>
          }
          footer={beneficiaries.length > 0 && <p className="text-gray-600">Showing {shown.length} of {beneficiaries.length} beneficiar{beneficiaries.length === 1 ? "y" : "ies"}</p>}
        >
          {beneficiaries.length === 0 ? (
            <EmptyState title="No beneficiaries yet" action={<Link className="btn btn-primary" href={href({ new: "1" })} scroll={false}>Add a beneficiary</Link>}>
              Add someone you send money to regularly, like a parent, a sibling or your landlord.
            </EmptyState>
          ) : shown.length === 0 ? (
            <EmptyState title="No beneficiaries match" />
          ) : (
            <Sheet className="overflow-x-auto">
              <table className="table min-w-[760px]">
                <caption className="sr-only">Your beneficiaries</caption>
                <thead>
                  <tr>
                    <th scope="col">Recipient / Entity</th>
                    <th scope="col">Bank Name</th>
                    <th scope="col">Account Number</th>
                    <th scope="col">Category</th>
                    <th scope="col">Next split</th>
                    <th scope="col" className="pr-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <Link href={`/beneficiaries/${b.id}`} className="hover:text-brand-500">{b.name}</Link>
                        {b.name !== b.accountName && <span className="block text-[11px] text-muted">{b.accountName}</span>}
                      </td>
                      <td>{b.bankName}</td>
                      <td className="tabular-nums">{maskAccount(b.accountNumber)}</td>
                      <td>
                        <span className="rounded-md border border-line px-1.5 py-1 text-xs whitespace-nowrap">{b.category}</span>
                      </td>
                      <td className="font-medium whitespace-nowrap">
                        {b.rule?.status === "active" ? nextSplit ?? "On next salary" : <span className="font-normal text-muted">{b.rule ? "Rule paused" : "No rule"}</span>}
                      </td>
                      <td className="pr-4">
                        <div className="flex items-center justify-end gap-1">
                          <Link href={`/beneficiaries/${b.id}`} aria-label={`View ${b.name}`} className="rounded p-1 text-ink hover:bg-panel"><EyeIcon size={16} /></Link>
                          <Link href={`/beneficiaries/${b.id}?edit=1`} aria-label={`Edit ${b.name}`} className="rounded p-1 text-ink hover:bg-panel"><PencilIcon size={16} /></Link>
                          <IconActionButton action={archiveBeneficiary} fields={{ id: b.id }} label={`Remove ${b.name}`} confirm={`Remove ${b.name} and their rule? Past transfers stay in your history.`} tone="danger">
                            <TrashIcon size={16} />
                          </IconActionButton>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Sheet>
          )}
        </Section>
      </Panel>

      {adding && (
        <Modal title="Add Recipient/Beneficiary" closeHref={href({ new: undefined })} size="lg">
          {banks ? (
            <BeneficiaryForm banks={banks} />
          ) : (
            <p role="alert" className="text-center text-sm text-muted">
              We could not load the list of banks from our payment provider, so beneficiaries cannot be added right now. Your existing beneficiaries are unaffected. Please try again in a few minutes.
            </p>
          )}
        </Modal>
      )}
    </>
  );
}
