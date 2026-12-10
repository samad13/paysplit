import type { Metadata } from "next";
import Link from "next/link";
import { requestPasswordReset } from "@/app/actions/auth";
import { ActionForm, Field, FormMessage, SubmitButton } from "@/components/form";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-center text-lg font-medium">Forgot password?</h1>
      <p className="mt-1 mb-6 text-center text-xs text-muted">Enter your email and we will send you a link to choose a new password.</p>
      <ActionForm action={requestPasswordReset} className="space-y-1" resetOnSuccess>
        <Field label="Email" name="email" type="email" autoComplete="email" placeholder="Enter your email" required />
        <FormMessage />
        <SubmitButton className="mt-3 h-12 w-full">Send reset link</SubmitButton>
      </ActionForm>
      <p className="mt-5 text-center text-xs text-muted">
        Remembered it? <Link className="text-brand-600 hover:underline" href="/login">Back to sign in</Link>
      </p>
    </>
  );
}
