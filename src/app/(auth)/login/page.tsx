import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signIn } from "@/app/actions/auth";
import { ActionForm, Field, FormMessage, PasswordField, SubmitButton } from "@/components/form";
import { currentUser } from "@/server/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await currentUser()) redirect("/dashboard");
  const { error } = await searchParams;

  return (
    <>
      <h1 className="text-center text-lg font-medium">Welcome back!</h1>
      <p className="mt-1 mb-6 text-center text-xs text-muted">Please enter your details to log in to your account</p>
      {error === "link" && (
        <p role="alert" className="mb-4 rounded-sm bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200 ring-inset">
          That link is invalid or has expired. Sign in, or request a new one.
        </p>
      )}
      <ActionForm action={signIn} className="space-y-1">
        <Field label="Email" name="email" type="email" autoComplete="email" placeholder="Enter your email" required />
        <PasswordField label="Password" name="password" autoComplete="current-password" placeholder="••••••••" required />
        <div className="flex justify-end pb-3 text-xs">
          <Link className="text-brand-600 hover:underline" href="/forgot-password">Forgot password</Link>
        </div>
        <FormMessage />
        <div className="-mx-5 mt-4 border-t border-line px-5 pt-5 sm:-mx-6 sm:px-6">
          <SubmitButton className="h-12 w-full">Confirm</SubmitButton>
        </div>
      </ActionForm>
      <p className="mt-5 text-center text-xs text-muted">
        Don&apos;t have an account? <Link className="text-brand-600 hover:underline" href="/signup">Create One</Link>
      </p>
    </>
  );
}
