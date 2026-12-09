import type { Metadata } from "next";
import Link from "next/link";
import { requestPasswordReset } from "@/app/actions/auth";
import { ActionForm, Field, FormMessage, SubmitButton } from "@/components/form";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1>Reset your password</h1>
      <p className="mt-1 mb-5 text-sm text-muted">Enter your email and we will send you a link to choose a new password.</p>
      <ActionForm action={requestPasswordReset} className="space-y-3" resetOnSuccess>
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <FormMessage />
        <SubmitButton className="w-full">Send reset link</SubmitButton>
      </ActionForm>
      <p className="mt-5 text-sm">
        <Link className="link" href="/login">Back to sign in</Link>
      </p>
    </>
  );
}
