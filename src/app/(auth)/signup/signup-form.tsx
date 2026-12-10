"use client";

import Link from "next/link";
import { useState } from "react";
import { resendVerification, signUp } from "@/app/actions/auth";
import { ActionForm, Field, FormMessage, PasswordField, SubmitButton } from "@/components/form";

export function SignUpForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (sentTo !== null) {
    return (
      <>
        <h1 className="text-center text-lg font-medium">Please check your email</h1>
        <p role="status" className="mt-1 text-center text-xs text-muted">
          We&apos;ve sent a verification link to <strong className="font-medium text-ink">{sentTo || "your email"}</strong>. Open it to finish creating your account.
        </p>
        <ActionForm action={resendVerification} className="mt-6 space-y-3">
          <input type="hidden" name="email" value={sentTo} />
          <FormMessage />
          <SubmitButton className="h-12 w-full">Resend verification email</SubmitButton>
          <p className="text-center text-xs text-muted">
            Wrong address? <Link className="text-brand-600 hover:underline" href="/signup" onClick={() => setSentTo(null)}>Start again</Link>
          </p>
        </ActionForm>
      </>
    );
  }

  return (
    <>
      <h1 className="text-center text-lg font-medium">Create an account</h1>
      <p className="mt-1 mb-6 text-center text-xs text-muted">Enter your details to create your account</p>
      <ActionForm action={signUp} className="space-y-1" onResult={(state) => state.ok && setSentTo((state.data?.email as string | undefined) ?? "")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="First Name" name="firstName" autoComplete="given-name" placeholder="Enter first name" required />
          <Field label="Last Name" name="lastName" autoComplete="family-name" placeholder="Enter last name" required />
        </div>
        <Field label="Email" name="email" type="email" autoComplete="email" placeholder="Enter your email" required />
        <PasswordField label="Password" name="password" autoComplete="new-password" required hint="8+ characters with upper and lower case letters and a number." />
        <PasswordField label="Confirm password" name="confirmPassword" autoComplete="new-password" required />
        <FormMessage />
        <SubmitButton className="mt-3 h-12 w-full">Confirm</SubmitButton>
      </ActionForm>
      <p className="mt-5 text-center text-xs text-muted">
        Already have an account? <Link className="text-brand-600 hover:underline" href="/login">Sign In</Link>
      </p>
    </>
  );
}
