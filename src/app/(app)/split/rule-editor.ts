import { maskAccount } from "@/lib/constants";
import { formatMoney, minorToDecimal } from "@/lib/money";
import { getBeneficiaries, getRule, getWallets } from "@/server/queries";
import type { RuleDraft } from "./rule-form";

/**
 * Everything the rule dialog needs. `ruleParam` is "new" or a rule id;
 * `preselect` is "wallet:<id>" or "beneficiary:<id>" for a new rule.
 * Returns null when the rule does not exist.
 */
export async function loadRuleEditor(userId: string, ruleParam: string, preselect = "") {
  const [wallets, beneficiaries] = await Promise.all([getWallets(userId), getBeneficiaries(userId)]);

  let draft: RuleDraft;
  let existingRuleId: string | null = null;
  if (ruleParam === "new") {
    // A destination that already has a rule opens that rule instead.
    const taken = [...wallets, ...beneficiaries].find((d) => preselect.endsWith(d.id) && d.rule);
    if (taken?.rule) existingRuleId = taken.rule.id;
    draft = { name: "", destination: taken ? "" : preselect, method: "fixed", value: "", priority: 1 };
  } else {
    const rule = /^[0-9a-f-]{36}$/.test(ruleParam) ? await getRule(userId, ruleParam) : null;
    if (!rule) return null;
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
    ...free(wallets).map((w) => ({ key: `wallet:${w.id}`, name: w.name, type: "wallet" as const, detail: `current bal: ${formatMoney(w.balanceMinor)}` })),
    ...free(beneficiaries).map((b) => ({ key: `beneficiary:${b.id}`, name: b.name, type: "beneficiary" as const, detail: `${b.bankName} ${maskAccount(b.accountNumber)}` })),
  ];
  return { draft, destinations, existingRuleId, hasAnyDestination: wallets.length + beneficiaries.length > 0 };
}
