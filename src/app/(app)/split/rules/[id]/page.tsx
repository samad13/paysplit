import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { deleteRule } from "@/app/actions/split";
import { ActionButton } from "@/components/form";
import { EmptyState, PageHeader } from "@/components/ui";
import { maskAccount } from "@/lib/constants";
import { minorToDecimal } from "@/lib/money";
import { getBeneficiaries, getRule, getWallets } from "@/server/queries";
import { requireUser } from "@/server/session";
import { RuleForm, type RuleDraft } from "../../rule-form";

export const metadata: Metadata = { title: "Split rule" };

/** `/split/rules/new` creates; `/split/rules/<id>` edits. */
export default async function RulePage({ params, searchParams }: PageProps<"/split/rules/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const query = await searchParams;
  const [wallets, beneficiaries] = await Promise.all([getWallets(user.id), getBeneficiaries(user.id)]);

  let draft: RuleDraft;
  if (id === "new") {
    const preselected = typeof query.wallet === "string" ? `wallet:${query.wallet}` : typeof query.beneficiary === "string" ? `beneficiary:${query.beneficiary}` : "";
    // A destination that already has a rule goes to that rule instead.
    const existing = [...wallets, ...beneficiaries].find((d) => preselected.endsWith(d.id) && d.rule);
    if (existing?.rule) redirect(`/split/rules/${existing.rule.id}`);
    draft = { name: "", destination: preselected, method: "fixed", value: "", priority: 1 };
  } else {
    const rule = /^[0-9a-f-]{36}$/.test(id) ? await getRule(user.id, id) : null;
    if (!rule) notFound();
    draft = {
      id: rule.id,
      name: rule.name,
      destination: `${rule.destinationType}:${rule.walletId ?? rule.beneficiaryId}`,
      method: rule.method,
      value: rule.method === "fixed" ? minorToDecimal(rule.value) : String(rule.value / 100),
      priority: rule.priority,
      status: rule.status,
    };
  }

  // Offer destinations without a rule, plus this rule's own destination.
  const free = <T extends { id: string; rule: { id: string } | null }>(list: T[]) => list.filter((d) => !d.rule || d.rule.id === draft.id);
  const destinations = [
    ...free(wallets).map((w) => ({ key: `wallet:${w.id}`, name: w.name, type: "wallet" as const, detail: w.category })),
    ...free(beneficiaries).map((b) => ({ key: `beneficiary:${b.id}`, name: b.name, type: "beneficiary" as const, detail: `${b.bankName} ${maskAccount(b.accountNumber)}` })),
  ];

  return (
    <>
      <PageHeader
        title={draft.id ? "Edit split rule" : "New split rule"}
        description="A rule sends a fixed amount or a percentage of each salary to one wallet or beneficiary."
        actions={<Link className="btn btn-secondary" href="/split">Cancel</Link>}
      />
      {destinations.length === 0 ? (
        <EmptyState
          title={wallets.length + beneficiaries.length === 0 ? "Add a destination first" : "Every destination already has a rule"}
          action={
            <>
              <Link className="btn btn-primary" href="/wallets">Create a wallet</Link>
              <Link className="btn btn-secondary" href="/beneficiaries">Add a beneficiary</Link>
            </>
          }
        >
          A rule needs somewhere to send money: a wallet (savings) or a beneficiary (another person or business).
        </EmptyState>
      ) : (
        <RuleForm rule={draft} destinations={destinations} verified={user.kycStatus === "approved"} />
      )}
      {draft.id && (
        <div className="mt-8 border-t border-line pt-4">
          <p className="mb-2 text-sm text-muted">Deleting a rule stops it running. Its past executions stay in your history.</p>
          <ActionButton action={deleteRule} fields={{ id: draft.id }} variant="danger" confirm="Delete this rule?">Delete rule</ActionButton>
        </div>
      )}
    </>
  );
}
