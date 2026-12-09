"use client";

import { useState } from "react";
import { saveRule } from "@/app/actions/split";
import { ActionForm, Field, FormMessage, SelectField, SubmitButton } from "@/components/form";
import { formatBps, formatMoney, parseAmountToMinor, parsePercentToBps } from "@/lib/money";

type Destination = { key: string; name: string; type: "wallet" | "beneficiary"; detail: string };
export type RuleDraft = { id?: string; name: string; destination: string; method: "fixed" | "percentage"; value: string; priority: number; status?: string };

/** The split-rule builder: one destination, one method, one value, one priority, then review. */
export function RuleForm({ rule, destinations, verified }: { rule: RuleDraft; destinations: Destination[]; verified: boolean }) {
  const [draft, setDraft] = useState(rule);
  const set = <K extends keyof RuleDraft>(key: K, value: RuleDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const destination = destinations.find((d) => d.key === draft.destination);
  const parsed = draft.method === "fixed" ? parseAmountToMinor(draft.value) : parsePercentToBps(draft.value);
  const valueText = parsed ? (draft.method === "fixed" ? formatMoney(parsed) : `${formatBps(parsed)} of each salary payment`) : null;
  const group = (type: Destination["type"]) => destinations.filter((d) => d.type === type);

  return (
    <ActionForm action={saveRule} className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="card space-y-4">
        {draft.id && <input type="hidden" name="id" value={draft.id} />}
        <Field label="Rule name" name="name" value={draft.name} onChange={(e) => set("name", e.target.value)} maxLength={60} placeholder="Monthly savings" required />

        <SelectField label="Send to" name="destination" value={draft.destination} onChange={(e) => set("destination", e.target.value)} required hint="Each wallet or beneficiary can have one rule.">
          <option value="" disabled>Choose a destination</option>
          {group("wallet").length > 0 && (
            <optgroup label="Wallets">
              {group("wallet").map((d) => <option key={d.key} value={d.key}>{d.name}</option>)}
            </optgroup>
          )}
          {group("beneficiary").length > 0 && (
            <optgroup label="Beneficiaries">
              {group("beneficiary").map((d) => <option key={d.key} value={d.key}>{d.name} ({d.detail})</option>)}
            </optgroup>
          )}
        </SelectField>

        <fieldset>
          <legend className="label">How much</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["fixed", "percentage"] as const).map((method) => (
              <label key={method} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${draft.method === method ? "border-brand-600 bg-brand-50" : "border-line"}`}>
                <input type="radio" name="method" value={method} checked={draft.method === method} onChange={() => setDraft((d) => ({ ...d, method, value: "" }))} />
                {method === "fixed" ? "Fixed amount" : "Percentage"}
              </label>
            ))}
          </div>
        </fieldset>

        <Field
          label={draft.method === "fixed" ? "Amount (₦)" : "Percentage of salary (%)"}
          name="value"
          inputMode="decimal"
          value={draft.value}
          onChange={(e) => set("value", e.target.value)}
          placeholder={draft.method === "fixed" ? "100000" : "10"}
          required
          hint={draft.method === "fixed" ? "Sent in full, or skipped if the salary cannot cover it." : "Always calculated on the full salary payment, rounded down to the kobo."}
        />

        <SelectField label="Priority" name="priority" value={draft.priority} onChange={(e) => set("priority", Number(e.target.value))} hint="1 runs first. If two rules share a priority, the older rule runs first.">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>{n}{n === 1 ? " (first)" : n === 10 ? " (last)" : ""}</option>
          ))}
        </SelectField>
      </div>

      <aside className="card h-fit space-y-4" aria-labelledby="review">
        <h2 id="review">Review</h2>
        <dl className="space-y-2 text-sm" aria-live="polite">
          <div><dt className="text-muted">Rule</dt><dd className="font-medium">{draft.name || "Not named yet"}</dd></div>
          <div><dt className="text-muted">Destination</dt><dd className="font-medium">{destination ? `${destination.name} (${destination.type})` : "Not chosen yet"}</dd></div>
          <div><dt className="text-muted">Allocation</dt><dd className="font-medium">{valueText ?? "Not set yet"}</dd></div>
          <div><dt className="text-muted">Priority</dt><dd className="font-medium">{draft.priority}</dd></div>
        </dl>
        {!verified && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200 ring-inset">
            You can save this as a draft now. Rules can only be activated after identity verification.
          </p>
        )}
        <FormMessage />
        <div className="flex flex-col gap-2">
          <SubmitButton name="intent" value="activate" disabled={!verified}>
            {draft.status === "active" ? "Save changes" : "Confirm and activate"}
          </SubmitButton>
          <SubmitButton name="intent" value="draft" variant="secondary">
            {draft.id ? (draft.status === "active" ? "Save without changing status" : "Save changes") : "Save as draft"}
          </SubmitButton>
        </div>
        <p className="hint">Saving a rule moves no money. It runs when your next salary arrives, or when you press Run now.</p>
      </aside>
    </ActionForm>
  );
}
