"use client";

import { useState } from "react";
import { resendVerification, signUp } from "@/app/actions/auth";
import { ActionForm, Field, FormMessage, SubmitButton } from "@/components/form";

export function SignUpForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (sentTo) {
    return (
      <div className="space-y-4">
        <p role="status" className="rounded-lg border border-brand-100 bg-brand-50 px-3 py-2 text-sm text-brand-900">
          We sent a verification link to <strong>{sentTo}</strong>. Open it to finish creating your account.
        </p>
        <ActionForm action={resendVerification} className="space-y-3">
          <input type="hidden" name="email" value={sentTo} />
          <FormMessage />
          <SubmitButton variant="secondary">Resend the link</SubmitButton>
        </ActionForm>
      </div>
    );
  }

  return (
    <ActionForm action={signUp} className="space-y-3" onResult={(state) => state.ok && setSentTo(state.data?.email ?? "")}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="First name" name="firstName" autoComplete="given-name" required />
        <Field label="Last name" name="lastName" autoComplete="family-name" required />
      </div>
      <Field label="Email" name="email" type="email" autoComplete="email" required />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        hint="At least 8 characters, with an uppercase letter, a lowercase letter and a number."
      />
      <Field label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" required />
      <FormMessage />
      <SubmitButton className="w-full">Create account</SubmitButton>
    </ActionForm>
  );
}
