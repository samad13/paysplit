"use client";

import { useRef, useState } from "react";
import { createBeneficiary, lookupAccount } from "@/app/actions/destinations";
import { ActionForm, Field, FieldError, FormMessage, SelectField, SubmitButton } from "@/components/form";
import { CheckIcon } from "@/components/icons";
import { BENEFICIARY_CATEGORIES } from "@/lib/constants";
import { initialFormState } from "@/lib/form";

type Lookup = { state: "idle" } | { state: "checking" } | { state: "found"; accountName: string; receipt: string } | { state: "error"; message: string };

/**
 * "Add Recipient/Beneficiary": pick the bank, type the 10-digit number and the
 * account holder's name appears under it. Saving sends back the server-signed
 * receipt of that lookup (not the name), so the name shown here is never trusted
 * and the bank is not asked twice.
 */
export function BeneficiaryForm({
  banks,
  returnTo,
  primaryLabel = "Create Rule",
  secondaryLabel = "Save",
  actions,
}: {
  banks: { name: string; code: string }[];
  returnTo?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
  /** Replaces the default Save / Create Rule buttons (the setup checklist uses its own). */
  actions?: React.ReactNode;
}) {
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [lookup, setLookup] = useState<Lookup>({ state: "idle" });
  const [name, setName] = useState("");
  const nameEdited = useRef(false);
  /** Only the latest lookup may update the form. */
  const latest = useRef(0);

  function check(bank: string, number: string) {
    const request = ++latest.current;
    if (!bank || !/^\d{10}$/.test(number)) {
      setLookup({ state: "idle" });
      return;
    }
    setLookup({ state: "checking" });
    const data = new FormData();
    data.set("bankCode", bank);
    data.set("accountNumber", number);
    lookupAccount(initialFormState, data).then(
      (result) => {
        if (request !== latest.current) return;
        if (result.ok && result.data) {
          const { accountName, receipt } = result.data as { accountName: string; receipt: string };
          setLookup({ state: "found", accountName, receipt });
          if (!nameEdited.current) setName(accountName);
        } else {
          setLookup({ state: "error", message: result.error ?? result.fieldErrors?.accountNumber ?? "We could not check that account." });
        }
      },
      () => request === latest.current && setLookup({ state: "error", message: "We could not check that account. Please try again." }),
    );
  }

  const ready = lookup.state === "found";

  return (
    <ActionForm action={createBeneficiary} className="space-y-4">
      {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
      {lookup.state === "found" && <input type="hidden" name="lookupReceipt" value={lookup.receipt} />}
      <SelectField label="Bank Name *" name="bankCode" value={bankCode} onChange={(e) => {
          setBankCode(e.target.value);
          check(e.target.value, accountNumber);
        }} required>
        <option value="" disabled>e.g Access bank</option>
        {banks.map((bank) => (
          <option key={bank.code} value={bank.code}>{bank.name}</option>
        ))}
      </SelectField>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Field
            label="Account Number (10 Digits)"
            name="accountNumber"
            inputMode="numeric"
            autoComplete="off"
            maxLength={10}
            placeholder="e.g 1234567890"
            value={accountNumber}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "");
              setAccountNumber(digits);
              check(bankCode, digits);
            }}
            required
          />
          <p aria-live="polite" className="min-h-5 text-xs">
            {lookup.state === "checking" && <span className="text-muted">Checking account…</span>}
            {lookup.state === "found" && (
              <span className="inline-flex items-center gap-1 font-medium text-[#0f9523]">
                {lookup.accountName}
                <span className="flex size-3.5 items-center justify-center rounded-full bg-[#0f9523] text-white"><CheckIcon size={10} /></span>
              </span>
            )}
            {lookup.state === "error" && <span className="text-red-700">{lookup.message}</span>}
          </p>
        </div>
        <SelectField label="Select Category" name="category" defaultValue="" required>
          <option value="" disabled>Choose a category</option>
          {BENEFICIARY_CATEGORIES.map((category) => (
            <option key={category}>{category}</option>
          ))}
        </SelectField>
      </div>

      <Field
        label="Display Name"
        name="name"
        maxLength={60}
        value={name}
        onChange={(e) => {
          nameEdited.current = true;
          setName(e.target.value);
        }}
        placeholder="Filled in from the account, or e.g Mum"
        required
      />
      <Field label="Payment Narration / Reference Note (optional)" name="narration" maxLength={80} placeholder="e.g., payment for rent" hint="Shown on their bank alert." />
      <FieldError name="bankCode" />
      <FormMessage />

      {actions ?? (
        <div className="-mx-5 grid grid-cols-2 gap-3 border-t border-line px-5 pt-5 sm:-mx-6 sm:px-6">
          <SubmitButton name="intent" value="save" variant="secondary" disabled={!ready} className="h-12">{secondaryLabel}</SubmitButton>
          <SubmitButton name="intent" value="save_rule" disabled={!ready} className="h-12">{primaryLabel}</SubmitButton>
        </div>
      )}
      <p className="text-center text-[11px] text-muted">Saving a beneficiary does not send any money.</p>
    </ActionForm>
  );
}
