export const WALLET_CATEGORIES = ["Savings", "Emergency", "Rent", "Bills", "Education", "Travel", "Investment", "Other"] as const;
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
  success: "Successful",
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
