import type { Metadata } from "next";
import Link from "next/link";
import { updatePassword } from "@/app/actions/auth";
import { ActionForm, Field, FormMessage, SubmitButton } from "@/components/form";
import { requireUser } from "@/server/session";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage() {
  await requireUser(); // the emailed link signs the user in before landing here
  return (
    <>
      <h1>Choose a new password</h1>
      <ActionForm action={updatePassword} className="mt-5 space-y-3" resetOnSuccess>
        <Field label="New password" name="password" type="password" autoComplete="new-password" required hint="At least 8 characters, with an uppercase letter, a lowercase letter and a number." />
        <Field label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" required />
        <FormMessage />
        <SubmitButton className="w-full">Update password</SubmitButton>
      </ActionForm>
      <p className="mt-5 text-sm">
        <Link className="link" href="/dashboard">Continue to your dashboard</Link>
      </p>
    </>
  );
}
