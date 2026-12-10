import { minorToDecimal } from "@/lib/money";
import { Field, SelectField } from "./form";

const ordinal = (n: number) => {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${suffix}`;
};

/** "Salary Income Source": employer, monthly salary and payday. Planning only; splits use the real pay-in. */
export function IncomeFields({ employer, expectedSalaryMinor, salaryDay }: { employer?: string | null; expectedSalaryMinor?: number | null; salaryDay?: number | null }) {
  return (
    <div className="space-y-4">
      <Field label="Employer" name="employer" defaultValue={employer ?? ""} maxLength={80} placeholder="e.g Talent Nation" autoComplete="organization" />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <span className="label">Monthly Salary Amount</span>
          <div className="mt-1.5 flex min-h-12 items-stretch overflow-hidden rounded-sm border border-line focus-within:border-brand-500">
            <span className="flex items-center border-r border-line px-3 text-sm text-ink">NGN</span>
            <label htmlFor="expected-salary" className="sr-only">Monthly salary in naira</label>
            <input
              id="expected-salary"
              name="expectedSalary"
              inputMode="decimal"
              defaultValue={expectedSalaryMinor ? minorToDecimal(expectedSalaryMinor) : ""}
              placeholder="₦850,000"
              className="w-full min-w-0 px-3 text-sm outline-none"
            />
          </div>
        </div>
        <SelectField label="Expected Payday Day of Month" name="salaryDay" defaultValue={salaryDay ?? ""} required hint="In shorter months the last day is used.">
          <option value="" disabled>Choose a day</option>
          {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
            <option key={day} value={day}>{ordinal(day)}</option>
          ))}
        </SelectField>
      </div>
    </div>
  );
}
