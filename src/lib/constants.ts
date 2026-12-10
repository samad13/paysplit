export const WALLET_CATEGORIES = ["Savings", "Emergency", "Rent", "Bills", "Education", "Travel", "Investment", "Other"] as const;
/** Wallet card colours from the design: a solid for the icon tile, a tint for the card. */
export const WALLET_ACCENTS = {
  blue: { label: "Blue", solid: "#33a7f5", tint: "#eaf6ff" },
  green: { label: "Green", solid: "#0f9523", tint: "#eaffed" },
  orange: { label: "Orange", solid: "#fc4f24", tint: "#ffede8" },
  purple: { label: "Purple", solid: "#8a38f5", tint: "#f0e5ff" },
} as const;
export type WalletAccent = keyof typeof WALLET_ACCENTS;
export const accentOf = (color: string) => WALLET_ACCENTS[(color in WALLET_ACCENTS ? color : "blue") as WalletAccent];

/** Icon per wallet category (files in public/figma). */
export const CATEGORY_ICON: Record<string, string> = { Travel: "airplane", Emergency: "health" };
export const categoryIcon = (category: string) => CATEGORY_ICON[category] ?? "wallet";

export const BENEFICIARY_CATEGORIES = ["Family", "Personal", "Rent", "Utilities", "Education", "Bills", "Other"] as const;

export const TRANSACTION_TYPE_LABELS = {
  salary_in: "Salary received",
  wallet_allocation: "Wallet allocation",
  beneficiary_transfer: "Beneficiary transfer",
  wallet_to_salary: "Wallet to salary",
} as const;

export const STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  retrying: "Retrying",
  success: "Success",
  failed: "Failed",
  reversed: "Reversed",
  successful: "Successful",
  partially_completed: "Partially completed",
  active: "Active",
  paused: "Paused",
  draft: "Draft",
  skipped: "Skipped",
  not_started: "Not started",
  in_progress: "In progress",
  pending_review: "Pending review",
  action_required: "Action required",
  approved: "Approved",
  rejected: "Rejected",
};

export const maskAccount = (accountNumber: string) => `••••••${accountNumber.slice(-4)}`;
