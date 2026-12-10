"use client";

import Link from "next/link";
import { useState } from "react";
import { saveProfile, verifyIdentity } from "@/app/actions/account";
import { ActionForm, Field, FieldError, FormMessage, SelectField, SubmitButton } from "@/components/form";
import { CheckIcon, ChevronLeftIcon, ShieldIcon } from "@/components/icons";
import { SelfieCapture } from "@/components/selfie-capture";

type IdType = { value: string; label: string; digits: number };
type Step = 0 | 1 | 2;

const STEPS = ["Profile Basics", "Identity Verification", "Biometric Liveness"] as const;
const LONG_NAMES: Record<string, string> = { bvn: "Bank Verification Number (BVN)", nin: "National ID (NIN)" };

/**
 * "Complete KYC": profile basics, then the ID, then a live selfie. The ID
 * number stays in the browser until the last step, where it is sent with the
 * selfie in one request.
 */
export function KycWizard({
  profile,
  countries,
  idTypes,
  approved,
  summary,
  lastAttempt,
}: {
  profile: { firstName: string; lastName: string; country: string | null; phone: string | null };
  countries: readonly { code: string; name: string; dialCode: string }[];
  idTypes: readonly IdType[] | null;
  approved: boolean;
  summary?: { document: string; liveness: string; verifiedOn: string } | null;
  lastAttempt?: { status: string; message: string | null } | null;
}) {
  const profileDone = Boolean(profile.country && profile.phone);
  const [step, setStep] = useState<Step>(approved ? 2 : profileDone ? 1 : 0);
  const [idType, setIdType] = useState(idTypes?.[0]?.value ?? "");
  const [idNumber, setIdNumber] = useState("");
  const [idError, setIdError] = useState("");
  const [captured, setCaptured] = useState(false);
  const [done, setDone] = useState(false);
  const selected = idTypes?.find((t) => t.value === idType);

  const continueWithId = () => {
    if (!selected) return;
    if (!new RegExp(`^\\d{${selected.digits}}$`).test(idNumber)) {
      setIdError(`Enter your ${selected.digits}-digit ${selected.label}.`);
      return;
    }
    setIdError("");
    setStep(2);
  };

  return (
    <div className="grid gap-3 rounded-2xl border border-line bg-surface p-2 sm:p-3 lg:grid-cols-[minmax(0,20rem)_1fr]">
      {/* Progress */}
      <aside className="flex flex-col items-center rounded-xl bg-linear-to-b from-brand-tint to-panel px-6 py-8 text-center">
        <span aria-hidden className="flex size-16 items-center justify-center rounded-2xl bg-white text-ink shadow-sm">
          <ShieldIcon size={30} />
        </span>
        <ol className="mt-8 flex flex-col items-center gap-1" aria-label="Verification steps">
          {STEPS.map((label, index) => {
            const complete = approved || index < step;
            const current = !approved && index === step;
            return (
              <li key={label} className="flex flex-col items-center gap-1" aria-current={current ? "step" : undefined}>
                {index > 0 && <span aria-hidden className="h-4 w-px bg-line" />}
                <span
                  className={`flex size-4 items-center justify-center rounded-full ${complete ? "bg-ink text-white" : current ? "bg-brand-500 text-white" : "border border-gray-300"}`}
                >
                  {complete && <CheckIcon size={10} />}
                </span>
                <span className={`text-sm ${current ? "text-brand-500" : complete ? "text-ink" : "text-muted"}`}>
                  {label}
                  {complete && <span className="sr-only"> (done)</span>}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="mt-8 max-w-56 text-xs text-muted">Financial rules require us to confirm who you are before you can receive salary or send money.</p>
      </aside>

      {/* Current step */}
      <div className="rounded-xl border border-line bg-panel p-2">
        <div className="flex h-10 items-center justify-between px-3 text-xs">
          {step > 0 && !approved ? (
            <button type="button" onClick={() => setStep((s) => (s - 1) as Step)} className="flex items-center gap-1 text-ink hover:text-brand-500">
              <ChevronLeftIcon size={14} /> Previous
            </button>
          ) : (
            <span />
          )}
          <span className="text-muted">Step {Math.min(step, 2) + 1} of 3</span>
        </div>

        <div className="rounded-md border border-line bg-surface p-4 sm:p-8">
          {approved ? (
            <>
              <h2 className="text-lg font-normal">You are verified</h2>
              <p className="mt-1 text-xs text-muted">You can receive salary, activate rules and send money.</p>
              {summary && (
                <dl className="mt-6 divide-y divide-line text-sm">
                  {[["Document", summary.document], ["Liveness check", summary.liveness], ["Verified on", summary.verifiedOn]].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4 py-3">
                      <dt className="text-muted">{label}</dt>
                      <dd className="font-medium">{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <Link href="/dashboard?setup=income" className="btn btn-primary mt-8 h-12 w-full">Continue to Setup Checklist</Link>
            </>
          ) : step === 0 ? (
            <>
              <h2 className="text-lg font-normal">Profile Basics</h2>
              <p className="mt-1 text-xs text-muted">Select your operating region. Your name must match your ID.</p>
              <ActionForm action={saveProfile} className="mt-6 space-y-4" onResult={(state) => state.ok && setStep(1)}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="First name" name="firstName" defaultValue={profile.firstName} autoComplete="given-name" required />
                  <Field label="Last name" name="lastName" defaultValue={profile.lastName} autoComplete="family-name" required />
                </div>
                <SelectField label="Country" name="country" defaultValue={profile.country ?? "NG"} required>
                  {countries.map((country) => (
                    <option key={country.code} value={country.code}>{country.name}</option>
                  ))}
                </SelectField>
                <div>
                  <label htmlFor="kyc-phone" className="label">Mobile Phone Number</label>
                  <div className="mt-1.5 flex min-h-12 items-stretch overflow-hidden rounded-sm border border-line focus-within:border-brand-500">
                    <span className="flex items-center border-r border-line px-3 text-sm">+234</span>
                    <input id="kyc-phone" name="phone" type="tel" defaultValue={profile.phone?.replace(/^\+234/, "") ?? ""} autoComplete="tel-national" placeholder="803 456 7890" required className="w-full min-w-0 px-3 text-sm outline-none" />
                  </div>
                  <FieldError name="phone" />
                </div>
                <p className="text-xs text-muted">We&apos;ll use this number for verification and messages about your account.</p>
                <FormMessage />
                <SubmitButton className="mt-6 h-12 w-full">Continue</SubmitButton>
              </ActionForm>
            </>
          ) : step === 1 ? (
            <>
              <h2 className="text-lg font-normal">Select Verification Region</h2>
              <p className="mt-1 text-xs text-muted">Provide government identification credentials corresponding to your country.</p>
              {!idTypes ? (
                <p className="mt-6 text-sm text-muted">Identity verification is not available in your country yet.</p>
              ) : (
                <div className="mt-6 space-y-5">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex cursor-pointer items-start justify-between gap-3 rounded-sm border border-ink p-3">
                      <span>
                        <span className="block text-sm">Nigeria Identity</span>
                        <span className="block text-xs text-muted">{idTypes.map((t) => t.label).join(" + ")}</span>
                      </span>
                      <input type="radio" name="region" defaultChecked className="mt-0.5 size-4 accent-ink" />
                    </label>
                    <label className="flex items-start justify-between gap-3 rounded-sm border border-line p-3 text-muted">
                      <span>
                        <span className="block text-sm">International ID</span>
                        <span className="block text-xs">Coming soon</span>
                      </span>
                      <input type="radio" name="region" disabled className="mt-0.5 size-4" />
                    </label>
                  </div>

                  <fieldset>
                    <legend className="label">Select Identity Verification Method *</legend>
                    <div className="mt-1.5 inline-flex rounded-sm bg-panel p-0.5">
                      {idTypes.map((type) => (
                        <label key={type.value} className={`cursor-pointer rounded-[10px] px-2.5 py-1.5 text-xs ${idType === type.value ? "bg-surface text-ink shadow-[0_0_1px_#00000040]" : "text-muted"}`}>
                          <input type="radio" name="method" value={type.value} checked={idType === type.value} onChange={() => { setIdType(type.value); setIdError(""); }} className="sr-only" />
                          {LONG_NAMES[type.value] ?? type.label}
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <div>
                    <label htmlFor="kyc-id" className="sr-only">{selected?.label} number</label>
                    <input
                      id="kyc-id"
                      className="input"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={selected?.digits ?? 11}
                      placeholder="e.g. 22334455667"
                      value={idNumber}
                      onChange={(e) => setIdNumber(e.target.value.replace(/\D/g, ""))}
                      onKeyDown={(e) => e.key === "Enter" && continueWithId()}
                      aria-invalid={idError ? true : undefined}
                      aria-describedby="kyc-id-help"
                    />
                    <p id="kyc-id-help" className={`mt-1.5 text-xs ${idError ? "font-medium text-red-700" : "text-muted"}`}>
                      {idError ||
                        (idType === "bvn"
                          ? "Dial *565*0# on your registered mobile number to check your BVN. We keep only the last 4 digits."
                          : "Your 11-digit NIN is on your NIN slip or national ID card. We keep only the last 4 digits.")}
                    </p>
                  </div>
                  <button type="button" className="btn btn-primary mt-4 h-12 w-full" onClick={continueWithId}>
                    Verify {selected?.label}
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <h2 className="text-lg font-normal">Biometric Liveness Verification</h2>
              <p className="mt-1 text-xs text-muted">Ensure you are in good lighting. Look directly into the camera frame.</p>
              {lastAttempt && lastAttempt.status !== "approved" && (
                <p className="mt-4 rounded-sm bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200 ring-inset">
                  {lastAttempt.status === "rejected" ? "Your last attempt was not successful." : "Your last attempt needs another try."} {lastAttempt.message}
                </p>
              )}
              <ActionForm action={verifyIdentity} className="mt-6 space-y-4" onResult={(state) => state.ok && setDone(true)}>
                <input type="hidden" name="idType" value={idType} />
                <input type="hidden" name="idNumber" value={idNumber} />
                <SelfieCapture name="selfie" onCapture={setCaptured} />
                <label className="flex items-start gap-2 text-xs text-muted">
                  <input type="checkbox" name="consent" className="mt-0.5 size-4 accent-brand-500" required />
                  <span>I consent to PaySplit checking this {selected?.label ?? "ID"} and selfie with its verification partner. The selfie is used for this check only and is not stored by PaySplit.</span>
                </label>
                <FieldError name="consent" />
                <FieldError name="idNumber" />
                <FormMessage />
                <SubmitButton className="h-12 w-full" disabled={!captured}>Submit for verification</SubmitButton>
              </ActionForm>
            </>
          )}
        </div>
      </div>

      {done && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4 backdrop-blur-[2px]">
          <div role="dialog" aria-modal="true" aria-labelledby="approved-title" className="w-full max-w-[360px] overflow-hidden rounded-xl bg-surface text-center shadow-2xl">
            <div className="bg-[radial-gradient(circle_at_50%_40%,#eaf6ff,#fff_70%)] px-6 pt-10 pb-6">
              <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-linear-to-b from-brand-500 to-brand-800 text-white shadow-lg">
                <CheckIcon size={30} />
              </span>
              <h2 id="approved-title" className="mt-5 text-base font-medium">Identity Approved</h2>
              <p className="mt-1 text-xs text-muted">Your {selected?.label ?? "ID"} and liveness check have been authenticated by the provider.</p>
            </div>
            <div className="px-6 pb-6">
              <Link href="/dashboard?setup=income" className="btn btn-primary h-12 w-full" autoFocus>Continue to Setup Checklist</Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
