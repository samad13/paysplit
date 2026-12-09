import type { Metadata } from "next";
import Link from "next/link";
import { saveProfile, verifyIdentity } from "@/app/actions/account";
import { ActionForm, Field, FieldError, FormMessage, SelectField, SubmitButton } from "@/components/form";
import { SelfieCapture } from "@/components/selfie-capture";
import { DetailList, Notice, PageHeader, StatusBadge } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { SUPPORTED_COUNTRIES, verificationProviderFor } from "@/server/providers";
import { getLatestKycAttempt } from "@/server/queries";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Identity verification" };

export default async function VerificationPage() {
  const user = await requireUser();
  const attempt = await getLatestKycAttempt(user.id);
  const profileDone = Boolean(user.country && user.phone);
  const approved = user.kycStatus === "approved";
  const provider = profileDone ? verificationProviderFor(user.country) : null;

  return (
    <>
      <PageHeader
        title="Identity verification"
        description="Financial rules require us to confirm who you are before you can receive salary or send money."
        actions={<StatusBadge status={user.kycStatus} />}
      />

      {approved ? (
        <div className="space-y-4">
          <Notice tone="good" title="You are verified" action={<Link className="btn btn-primary btn-sm" href="/dashboard">Go to dashboard</Link>}>
            You can receive salary, activate rules and send money.
          </Notice>
          {attempt && (
            <div className="card max-w-lg">
              <DetailList
                items={[
                  ["Document", `${attempt.idType.toUpperCase()} ending ${attempt.idLast4}`],
                  ["Liveness check", attempt.livenessPassed ? "Passed" : "Not passed"],
                  ["Verified on", formatDateTime(attempt.createdAt)],
                ]}
              />
            </div>
          )}
        </div>
      ) : (
        <ol className="space-y-4">
          <li className="card max-w-2xl">
            <h2>
              Step 1: Your details {profileDone && <span className="ml-2 text-sm font-normal text-emerald-700">Done</span>}
            </h2>
            <ActionForm action={saveProfile} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="First name" name="firstName" defaultValue={user.firstName} autoComplete="given-name" required hint="As it appears on your ID." />
                <Field label="Last name" name="lastName" defaultValue={user.lastName} autoComplete="family-name" required />
                <SelectField label="Country" name="country" defaultValue={user.country ?? "NG"} required>
                  {SUPPORTED_COUNTRIES.map((country) => (
                    <option key={country.code} value={country.code}>{country.name}</option>
                  ))}
                </SelectField>
                <Field label="Phone number" name="phone" type="tel" defaultValue={user.phone ?? ""} autoComplete="tel" placeholder="0801 234 5678" required />
              </div>
              <FormMessage />
              <SubmitButton variant={profileDone ? "secondary" : "primary"}>{profileDone ? "Update details" : "Save and continue"}</SubmitButton>
            </ActionForm>
          </li>

          <li className="card max-w-2xl">
            <h2>Step 2: Confirm your identity</h2>
            {!profileDone ? (
              <p className="mt-2 text-sm text-muted">Complete step 1 first.</p>
            ) : !provider ? (
              <p className="mt-2 text-sm text-muted">Identity verification is not available in your country yet.</p>
            ) : (
              <>
                {attempt && attempt.status !== "approved" && (
                  <div className="mt-3">
                    <Notice tone={attempt.status === "rejected" ? "bad" : "warn"} title={attempt.status === "rejected" ? "Your last attempt was not successful" : "Your last attempt needs another try"}>
                      {attempt.message} You can try again below; we cannot promise the next attempt will pass.
                    </Notice>
                  </div>
                )}
                <ActionForm action={verifyIdentity} className="mt-4 space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <SelectField label="ID type" name="idType" required hint="You only need one.">
                      {provider.idTypes.map((type) => (
                        <option key={type.value} value={type.value}>{type.label}</option>
                      ))}
                    </SelectField>
                    <Field label="ID number" name="idNumber" inputMode="numeric" autoComplete="off" maxLength={11} required hint="11 digits. We keep only the last 4." />
                  </div>
                  <SelfieCapture name="selfie" />
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" name="consent" className="mt-0.5 size-4" required />
                    <span>I consent to PaySplit checking this ID and selfie with its verification partner. The selfie is used for this check only and is not stored by PaySplit.</span>
                  </label>
                  <FieldError name="consent" />
                  <FormMessage />
                  <SubmitButton>Verify my identity</SubmitButton>
                </ActionForm>
              </>
            )}
          </li>
        </ol>
      )}
    </>
  );
}
