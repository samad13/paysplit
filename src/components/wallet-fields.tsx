import { WALLET_ACCENTS, WALLET_CATEGORIES } from "@/lib/constants";
import { minorToDecimal } from "@/lib/money";
import type { Wallet } from "@/server/db/schema";
import { Field, SelectField } from "./form";

/** Shared by the create and edit wallet dialogs, laid out as in the "Create New Wallet" design. */
export function WalletFields({ wallet }: { wallet?: Wallet }) {
  const accent = wallet?.accentColor ?? "blue";
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Wallet Name *" name="name" defaultValue={wallet?.name} maxLength={60} placeholder="e.g Children school fees" required />
        <SelectField label="Select Category" name="category" defaultValue={wallet?.category ?? ""} required>
          <option value="" disabled>Choose a category</option>
          {WALLET_CATEGORIES.map((category) => (
            <option key={category}>{category}</option>
          ))}
        </SelectField>
      </div>

      <div className="group grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <div className="group-has-[[name=noTarget]:checked]:opacity-50">
            <Field
              label="Budget Target Amount (₦)"
              name="target"
              inputMode="decimal"
              defaultValue={wallet?.targetMinor ? minorToDecimal(wallet.targetMinor) : ""}
              placeholder="e.g ₦1,500,000"
              hint="A goal to track. It never locks your money."
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-ink">
            <input type="checkbox" name="noTarget" defaultChecked={Boolean(wallet && !wallet.targetMinor)} className="size-4 rounded accent-brand-500" />
            No Targeted Amount
          </label>
        </div>

        <fieldset>
          <legend className="label">Accent Color</legend>
          <div className="mt-1.5 flex min-h-12 flex-wrap items-center gap-2 rounded-sm border border-line px-3">
            {Object.entries(WALLET_ACCENTS).map(([key, { label, solid }]) => (
              <label key={key} className="flex cursor-pointer items-center gap-1.5 rounded-full py-1 pr-2 pl-1 text-xs has-checked:bg-panel has-checked:ring-1 has-checked:ring-line has-focus-visible:outline-2 has-focus-visible:outline-brand-500">
                <input type="radio" name="accentColor" value={key} defaultChecked={accent === key} className="sr-only" />
                <span className="size-5 rounded-full" style={{ backgroundColor: solid }} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <Field label="Description (optional)" name="description" defaultValue={wallet?.description ?? ""} maxLength={200} placeholder="What is this wallet for?" />
    </div>
  );
}
