"use client";

import { useState } from "react";
import { saveRule } from "@/app/actions/split";
import { ActionForm, Field, FieldError, FormMessage, SelectField, SubmitButton } from "@/components/form";
import { UsersIcon, WalletIcon } from "@/components/icons";
import { formatBps, formatMoney, parseAmountToMinor, parsePercentToBps } from "@/lib/money";

type Destination = { key: string; name: string; type: "wallet" | "beneficiary"; detail: string };
export type RuleDraft = { id?: string; name: string; destination: string; method: "fixed" | "percentage"; value: string; priority: number; status?: string };

/**
 * The "Create Split Rule" form: name and priority, where the money goes
 * (wallet or beneficiary), then a fixed amount or a percentage.
 */
export function RuleForm({
  rule,
  destinations,
  verified,
  returnTo,
  submitLabel,
  showDraft = true,
}: {
  rule: RuleDraft;
  destinations: Destination[];
  verified: boolean;
  returnTo?: string;
  submitLabel?: string;
  showDraft?: boolean;
}) {
  const [draft, setDraft] = useState(rule);
  const initialType = (rule.destination.split(":")[0] as Destination["type"]) || (destinations.some((d) => d.type === "wallet") ? "wallet" : "beneficiary");
  const [type, setType] = useState<Destination["type"]>(initialType);
  const set = <K extends keyof RuleDraft>(key: K, value: RuleDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const options = destinations.filter((d) => d.type === type);
  const parsed = draft.method === "fixed" ? parseAmountToMinor(draft.value) : parsePercentToBps(draft.value);
  const valueText = parsed ? (draft.method === "fixed" ? `${formatMoney(parsed)} from every salary payment` : `${formatBps(parsed)} of every salary payment`) : null;

  return (
    <ActionForm action={saveRule} className="space-y-4">
      {draft.id && <input type="hidden" name="id" value={draft.id} />}
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}

      <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
        <Field label="Rule Name *" name="name" value={draft.name} onChange={(e) => set("name", e.target.value)} maxLength={60} placeholder="e.g Payment for rent" required />
        <SelectField label="Priority" name="priority" value={draft.priority} onChange={(e) => set("priority", Number(e.target.value))} hint="1 runs first.">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </SelectField>
      </div>

      <fieldset>
        <legend className="label">Destination Type *</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["wallet", "Move to Wallet", "Internal budget, savings account", WalletIcon],
              ["beneficiary", "Send to Beneficiary", "External bank payout", UsersIcon],
            ] as const
          ).map(([value, title, detail, Glyph]) => (
            <label
              key={value}
              className={`flex cursor-pointer items-center gap-3 rounded-sm border px-3 py-3 ${type === value ? "border-ink" : "border-line hover:border-gray-400"}`}
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-panel text-ink">
                <Glyph size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-ink">{title}</span>
                <span className="block truncate text-xs text-muted">{detail}</span>
              </span>
              <input
                type="radio"
                name="destinationType"
                value={value}
                checked={type === value}
                onChange={() => {
                  setType(value);
                  set("destination", "");
                }}
                className="size-4 accent-ink"
              />
            </label>
          ))}
        </div>
      </fieldset>

      {options.length === 0 ? (
        <p className="rounded-sm bg-panel px-3 py-3 text-sm text-muted">
          {type === "wallet" ? "Every wallet already has a rule, or you have none yet." : "Every beneficiary already has a rule, or you have none yet."}{" "}
          <a className="link" href={type === "wallet" ? "/wallets?new=1" : "/beneficiaries?new=1"}>{type === "wallet" ? "Create a wallet" : "Add a beneficiary"}</a>
        </p>
      ) : (
        <SelectField label={type === "wallet" ? "Select Wallet *" : "Select Beneficiary *"} name="destination" value={draft.destination} onChange={(e) => set("destination", e.target.value)} required>
          <option value="" disabled>{type === "wallet" ? "Choose a wallet" : "Choose a beneficiary"}</option>
          {options.map((d) => (
            <option key={d.key} value={d.key}>
              {d.name} ({d.detail})
            </option>
          ))}
        </SelectField>
      )}
      {options.length === 0 && <FieldError name="destination" />}

      <fieldset>
        <legend className="label">Allocation Method &amp; Value *</legend>
        <div className="mb-2 inline-flex rounded-sm bg-panel p-0.5">
          {(["fixed", "percentage"] as const).map((method) => (
            <label key={method} className={`cursor-pointer rounded-[10px] px-2.5 py-1.5 text-xs ${draft.method === method ? "bg-surface text-ink shadow-[0_0_1px_#00000040]" : "text-muted"}`}>
              <input type="radio" name="method" value={method} checked={draft.method === method} onChange={() => setDraft((d) => ({ ...d, method, value: "" }))} className="sr-only" />
              {method === "fixed" ? "Fix Amount (₦)" : "Percentage (%)"}
            </label>
          ))}
        </div>
        <Field
          label={draft.method === "fixed" ? "Amount in naira" : "Percentage of salary"}
          name="value"
          inputMode="decimal"
          value={draft.value}
          onChange={(e) => set("value", e.target.value)}
          placeholder={draft.method === "fixed" ? "e.g ₦30,000" : "e.g 10"}
          required
          hint={valueText ?? (draft.method === "fixed" ? "Sent in full, or skipped if the salary cannot cover it." : "Calculated on the full salary payment, rounded down to the kobo.")}
        />
      </fieldset>

      {!verified && (
        <p className="rounded-sm bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200 ring-inset">
          You can save this as a draft now. Rules can only be activated after identity verification.
        </p>
      )}
      <FormMessage />
      <div className="-mx-5 flex flex-col gap-2 border-t border-line px-5 pt-5 sm:-mx-6 sm:px-6">
        <SubmitButton name="intent" value="activate" disabled={!verified} className="h-12 w-full">
          {submitLabel ?? (draft.status === "active" ? "Save Split Rule" : "Activate Split Rule")}
        </SubmitButton>
        {showDraft && (
          <SubmitButton name="intent" value="draft" variant="secondary" className="h-12 w-full">
            {draft.id ? (draft.status === "active" ? "Save without changing status" : "Save changes") : "Save as draft"}
          </SubmitButton>
        )}
      </div>
    </ActionForm>
  );
}
