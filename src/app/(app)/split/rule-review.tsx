import Link from "next/link";
import { ordinal } from "@/lib/dates";
import { activateRule } from "@/app/actions/split";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";
import { describeRule } from "@/components/rule-summary";
import { DetailList, Modal, ModalActions, Notice } from "@/components/ui";
import { BPS_SCALE, formatBps, formatMoney } from "@/lib/money";
import type { getRules } from "@/server/queries";
import { planSplit } from "@/server/split/allocate";

type Rule = Awaited<ReturnType<typeof getRules>>[number];

/**
 * FR-16: the summary a user confirms before a rule becomes active. It shows
 * every field of the rule and what it would do with the expected salary,
 * alongside the rules that are already active.
 */
export function RuleReview({ rule, rules, baselineMinor, verified, closeHref, next }: { rule: Rule; rules: Rule[]; baselineMinor: number; verified: boolean; closeHref: string; next?: string }) {
  const editHref = `/split?rule=${rule.id}`;
  const withThis = [...rules.filter((r) => r.status === "active" && r.id !== rule.id), rule];
  const plan = baselineMinor > 0 ? planSplit({ salaryMinor: baselineMinor, availableMinor: baselineMinor, rules: withThis }) : null;
  const item = plan?.items.find((i) => i.ruleId === rule.id);
  const order = plan ? plan.items.findIndex((i) => i.ruleId === rule.id) + 1 : null;
  const percentTotal = withThis.filter((r) => r.method === "percentage").reduce((sum, r) => sum + r.value, 0);

  const problems = [
    rule.destinationArchived && "The destination was removed. Edit the rule and choose another one.",
    !rule.name.trim() && "The rule has no name.",
  ].filter(Boolean) as string[];

  return (
    <Modal title="Review split rule" description="Check where your salary will go. Nothing moves until a salary payment arrives." closeHref={closeHref}>
      <DetailList
        items={[
          ["Rule name", rule.name],
          ["Destination", `${rule.destinationName} (${rule.destinationType === "wallet" ? "wallet" : "beneficiary, external bank transfer"})`],
          ...(rule.destinationCategory ? ([["Category", rule.destinationCategory]] as [string, string][]) : []),
          ["Allocation method", rule.method === "fixed" ? "Fixed amount" : "Percentage of salary"],
          ["Allocation value", describeRule(rule)],
          ["Priority", `${rule.priority} (1 runs first)`],
        ]}
      />

      <div className="mt-4 space-y-3">
        {plan && item && (
          <p className="rounded-sm bg-panel px-3 py-3 text-sm">
            With an expected salary of {formatMoney(baselineMinor, { trim: true })}, this rule runs {ordinal(order!)} of {plan.items.length} and{" "}
            {item.outcome === "allocated" ? (
              <>sends <strong>{formatMoney(item.allocatedMinor)}</strong>.</>
            ) : (
              <>would be <strong>skipped</strong>: higher-priority rules leave {formatMoney(item.availableBeforeMinor)}, and it needs {formatMoney(item.requestedMinor)}. Rules are never paid in part.</>
            )}
          </p>
        )}
        {percentTotal > BPS_SCALE && <Notice tone="bad" title={`Your active percentage rules would add up to ${formatBps(percentTotal)}`}>Lower-priority rules will be skipped every time.</Notice>}
        {rule.destinationType === "beneficiary" && <p className="text-xs text-muted">Each salary will send a bank transfer to this beneficiary. You get a receipt for every transfer.</p>}
        {!verified && (
          <Notice title="Verify your identity to activate" action={<Link className="btn btn-primary btn-sm" href="/verification">Verify identity</Link>}>
            Your rule is saved as a draft. Splits and transfers are blocked until your identity is verified.
          </Notice>
        )}
        {problems.map((p) => <Notice key={p} tone="bad" title="This rule cannot be activated">{p}</Notice>)}
      </div>

      <ActionForm action={activateRule}>
        <input type="hidden" name="id" value={rule.id} />
        <input type="hidden" name="confirm" value="yes" />
        {next && <input type="hidden" name="returnTo" value={next} />}
        <div className="mt-4"><FormMessage /></div>
        <ModalActions>
          <Link href={editHref} scroll={false} className="btn btn-secondary">Back to edit</Link>
          <SubmitButton disabled={!verified || problems.length > 0}>Confirm activation</SubmitButton>
        </ModalActions>
      </ActionForm>
    </Modal>
  );
}

