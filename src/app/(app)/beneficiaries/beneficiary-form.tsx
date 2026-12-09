"use client";

import { useState } from "react";
import { createBeneficiary, lookupAccount } from "@/app/actions/destinations";
import { ActionForm, Field, FormMessage, SelectField, SubmitButton } from "@/components/form";
import { BENEFICIARY_CATEGORIES } from "@/lib/constants";

type Resolved = { accountName: string; bankCode: string; accountNumber: string };

/**
 * Two steps: look the account up and show whose it is, then save. The server
 * resolves the account again on save, so the name shown here is never trusted.
 */
export function BeneficiaryForm({ banks }: { banks: { name: string; code: string }[] }) {
  const [resolved, setResolved] = useState<Resolved | null>(null);

  if (!resolved) {
    return (
      <ActionForm action={lookupAccount} className="space-y-3" onResult={(state) => state.ok && state.data && setResolved(state.data as Resolved)}>
        <SelectField label="Bank" name="bankCode" defaultValue="" required>
          <option value="" disabled>Choose a bank</option>
          {banks.map((bank) => (
            <option key={bank.code} value={bank.code}>{bank.name}</option>
          ))}
        </SelectField>
        <Field label="Account number" name="accountNumber" inputMode="numeric" maxLength={10} autoComplete="off" required hint="10 digits." />
        <FormMessage />
        <SubmitButton>Check account</SubmitButton>
      </ActionForm>
    );
  }

  const bankName = banks.find((bank) => bank.code === resolved.bankCode)?.name;
  return (
    <ActionForm action={createBeneficiary} className="space-y-3">
      <div className="rounded-lg border border-brand-100 bg-brand-50 px-3 py-2 text-sm" role="status">
        <p className="font-semibold text-brand-900">{resolved.accountName}</p>
        <p className="text-brand-900">
          {bankName} · {resolved.accountNumber}
        </p>
        <button type="button" className="link mt-1 text-xs" onClick={() => setResolved(null)}>
          Not the right account? Change it
        </button>
      </div>
      <input type="hidden" name="bankCode" value={resolved.bankCode} />
      <input type="hidden" name="accountNumber" value={resolved.accountNumber} />
      <Field label="Beneficiary name" name="name" maxLength={60} placeholder="Mum" required hint="What you call them." />
      <SelectField label="Category" name="category" defaultValue="" required>
        <option value="" disabled>Choose a category</option>
        {BENEFICIARY_CATEGORIES.map((category) => (
          <option key={category}>{category}</option>
        ))}
      </SelectField>
      <Field label="Narration (optional)" name="narration" maxLength={80} placeholder="Monthly upkeep" hint="Shown on their bank alert." />
      <FormMessage />
      <div className="flex flex-col gap-2">
        <SubmitButton name="intent" value="save_rule">Save and create split rule</SubmitButton>
        <SubmitButton name="intent" value="save" variant="secondary">Save beneficiary</SubmitButton>
      </div>
      <p className="hint">Saving a beneficiary does not send any money.</p>
    </ActionForm>
  );
}
