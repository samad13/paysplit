import type { Metadata } from "next";
import Link from "next/link";
import { savePreferences, saveProfile } from "@/app/actions/account";
import { signOut, updatePassword } from "@/app/actions/auth";
import { CopyButton } from "@/components/client-bits";
import { ActionForm, Field, FormMessage, SelectField, SubmitButton } from "@/components/form";
import { DetailList, PageHeader, StatusBadge } from "@/components/ui";
import { SUPPORTED_COUNTRIES } from "@/server/providers";
import { getCollectionAccount } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUser();
  const account = await getCollectionAccount(user.id);
  const verified = user.kycStatus === "approved";

  return (
    <>
      <PageHeader title="Settings" description="Your profile, salary schedule, notifications and security." />
      <div className="grid max-w-4xl gap-4 lg:grid-cols-2">
        <section className="card" aria-labelledby="profile">
          <h2 id="profile">Profile</h2>
          <ActionForm action={saveProfile} className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="First name" name="firstName" defaultValue={user.firstName} readOnly={verified} required />
              <Field label="Last name" name="lastName" defaultValue={user.lastName} readOnly={verified} required />
            </div>
            {verified && <p className="hint">Your name matches your verified ID and can no longer be changed here.</p>}
            <Field label="Email" name="email" defaultValue={user.email} readOnly disabled hint="Your sign-in address." />
            <SelectField label="Country" name="country" defaultValue={user.country ?? "NG"}>
              {SUPPORTED_COUNTRIES.map((country) => <option key={country.code} value={country.code}>{country.name}</option>)}
            </SelectField>
            <Field label="Phone number" name="phone" type="tel" defaultValue={user.phone ?? ""} autoComplete="tel" required />
            <FormMessage />
            <SubmitButton variant="secondary">Save profile</SubmitButton>
          </ActionForm>
        </section>

        <div className="space-y-4">
          <section className="card" aria-labelledby="verification">
            <div className="flex items-center justify-between">
              <h2 id="verification">Identity verification</h2>
              <StatusBadge status={user.kycStatus} />
            </div>
            <p className="mt-2 text-sm text-muted">{verified ? "You can receive salary and send money." : "Verify your identity to receive salary and send money."}</p>
            <Link className="btn btn-secondary btn-sm mt-3" href="/verification">{verified ? "View details" : "Continue verification"}</Link>
          </section>

          <section className="card" aria-labelledby="salary-account">
            <h2 id="salary-account">Salary account</h2>
            {account?.status === "active" ? (
              <>
                <DetailList items={[["Account number", account.accountNumber], ["Bank", account.bankName], ["Account name", account.accountName]]} />
                <div className="mt-2"><CopyButton value={`${account.accountName}\n${account.accountNumber}\n${account.bankName}`} label="Copy details" /></div>
              </>
            ) : (
              <p className="mt-2 text-sm text-muted">{verified ? "Your account is being set up. Check your dashboard." : "Available after identity verification."}</p>
            )}
          </section>
        </div>

        <section className="card" aria-labelledby="preferences">
          <h2 id="preferences">Salary day and notifications</h2>
          <ActionForm action={savePreferences} className="mt-4 space-y-3">
            <Field
              label="Expected salary day of the month"
              name="salaryDay"
              type="number"
              min={1}
              max={31}
              defaultValue={user.salaryDay ?? ""}
              required
              hint="1 to 31. In shorter months the last day is used. This is only an estimate for reminders; it never triggers a split."
            />
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="notifyEmail" defaultChecked={user.notifyEmail} className="mt-0.5 size-4" />
              <span>
                Email me about salary received, completed splits, receipts and reminders.
                <span className="block text-xs text-muted">Security alerts, verification results and failed-transfer alerts are always sent.</span>
              </span>
            </label>
            <FormMessage />
            <SubmitButton variant="secondary">Save preferences</SubmitButton>
          </ActionForm>
        </section>

        <section className="card" aria-labelledby="security">
          <h2 id="security">Security</h2>
          <ActionForm action={updatePassword} className="mt-4 space-y-3" resetOnSuccess>
            <Field label="New password" name="password" type="password" autoComplete="new-password" required hint="At least 8 characters, with an uppercase letter, a lowercase letter and a number." />
            <Field label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" required />
            <FormMessage />
            <SubmitButton variant="secondary">Change password</SubmitButton>
          </ActionForm>
          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <form action={signOut}>
              <button className="btn btn-secondary btn-sm">Sign out</button>
            </form>
            <a className="btn btn-secondary btn-sm" href="/api/export">Download my data (JSON)</a>
          </div>
        </section>
      </div>
    </>
  );
}
