import { WALLET_CATEGORIES } from "@/lib/constants";
import { minorToDecimal } from "@/lib/money";
import type { Wallet } from "@/server/db/schema";
import { Field, SelectField } from "./form";

/** Shared by the create and edit wallet forms. */
export function WalletFields({ wallet }: { wallet?: Wallet }) {
  return (
    <>
      <Field label="Wallet name" name="name" defaultValue={wallet?.name} maxLength={60} placeholder="Emergency fund" required />
      <SelectField label="Category" name="category" defaultValue={wallet?.category ?? ""} required>
        <option value="" disabled>Choose a category</option>
        {WALLET_CATEGORIES.map((category) => (
          <option key={category}>{category}</option>
        ))}
      </SelectField>
      <Field
        label="Target amount (₦, optional)"
        name="target"
        inputMode="decimal"
        defaultValue={wallet?.targetMinor ? minorToDecimal(wallet.targetMinor) : ""}
        placeholder="500000"
        hint="A goal to track progress against. It does not lock your money."
      />
      <Field label="Description (optional)" name="description" defaultValue={wallet?.description ?? ""} maxLength={200} />
    </>
  );
}
