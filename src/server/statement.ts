import { TRANSACTION_TYPE_LABELS } from "@/lib/constants";
import { formatDateTime } from "@/lib/dates";
import { minorToDecimal } from "@/lib/money";
import type { Transaction } from "./db/schema";

/**
 * Effect of a transaction on the SALARY ACCOUNT balance. Only settled money
 * counts: a pending transfer is "held", a failed one changed nothing.
 */
export function salaryEffect(txn: Pick<Transaction, "type" | "status" | "amountMinor">): number {
  if (txn.status !== "success") return 0;
  return txn.type === "salary_in" || txn.type === "wallet_to_salary" ? txn.amountMinor : -txn.amountMinor;
}

export function statementTotals(rows: Transaction[]) {
  const settled = rows.filter((r) => r.status === "success");
  const sum = (type: Transaction["type"]) => settled.filter((r) => r.type === type).reduce((total, r) => total + r.amountMinor, 0);
  return {
    salaryInMinor: sum("salary_in"),
    toWalletsMinor: sum("wallet_allocation"),
    toBeneficiariesMinor: sum("beneficiary_transfer"),
    backToSalaryMinor: sum("wallet_to_salary"),
    netSalaryAccountMinor: rows.reduce((total, r) => total + salaryEffect(r), 0),
  };
}

/** Quote for CSV, and neutralise spreadsheet formula injection in free text. */
function cell(value: string | number): string {
  let text = String(value);
  const isNumber = /^-?\d+(\.\d+)?$/.test(text);
  if (!isNumber && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function statementCsv(rows: Transaction[]): string {
  const header = ["Date", "Reference", "Type", "Description", "From", "To", "Status", "Amount (NGN)", "Salary account effect (NGN)"];
  const lines = rows.map((r) =>
    [
      formatDateTime(r.createdAt),
      r.reference,
      TRANSACTION_TYPE_LABELS[r.type],
      r.description,
      r.sourceLabel,
      r.destinationLabel,
      r.status,
      minorToDecimal(r.amountMinor),
      minorToDecimal(salaryEffect(r)),
    ]
      .map(cell)
      .join(","),
  );
  return [header.join(","), ...lines].join("\r\n") + "\r\n";
}
