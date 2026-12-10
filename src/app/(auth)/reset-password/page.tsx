import type { Metadata } from "next";
import Link from "next/link";
import { updatePassword } from "@/app/actions/auth";
import { ActionForm, FormMessage, PasswordField, SubmitButton } from "@/components/form";
import { hasRecovery } from "@/server/recovery";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage() {
  const user = await requireUser(); // the emailed link signs the user in before landing here
  if (!(await hasRecovery(user.id))) {
    return (
      <>
        <h1 className="text-center text-lg font-medium">This reset link has expired</h1>
        <p className="mt-2 mb-6 text-center text-sm text-muted">Reset links work once, for 15 minutes. Request a new one to choose a password.</p>
        <Link className="btn btn-primary h-12 w-full" href="/forgot-password">Request a new link</Link>
      </>
    );
  }
  return (
    <>
      <h1 className="text-center text-lg font-medium">Choose a new password</h1>
      <p className="mt-1 mb-6 text-center text-xs text-muted">You&apos;ll use it the next time you sign in.</p>
      <ActionForm action={updatePassword} className="space-y-1" resetOnSuccess>
        <PasswordField label="New password" name="password" autoComplete="new-password" required hint="8+ characters with upper and lower case letters and a number." />
        <PasswordField label="Confirm new password" name="confirmPassword" autoComplete="new-password" required />
        <FormMessage />
        <SubmitButton className="mt-3 h-12 w-full">Update password</SubmitButton>
      </ActionForm>
      <p className="mt-5 text-center text-xs text-muted">
        <Link className="text-brand-600 hover:underline" href="/dashboard">Continue to your dashboard</Link>
      </p>
    </>
  );
}
