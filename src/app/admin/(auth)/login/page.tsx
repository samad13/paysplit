import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { adminSignIn } from "@/app/actions/admin";
import { ActionForm, Field, FormMessage, PasswordField, SubmitButton } from "@/components/form";
import { currentUser } from "@/server/session";

export const metadata: Metadata = { title: "Admin sign in" };

export default async function AdminLoginPage({ searchParams }: PageProps<"/admin/login">) {
  const user = await currentUser();
  if (user?.role === "admin") redirect("/admin");
  const { error } = await searchParams;

  return (
    <>
      <h1 className="text-center text-xl font-medium">Welcome back!</h1>
      <p className="mt-1 mb-6 text-center text-xs text-muted">Please enter your details, to log in to your account</p>
      {error === "link" && (
        <p role="alert" className="mb-4 rounded-sm bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200 ring-inset">
          That link is invalid or has expired. Sign in, or request a new one.
        </p>
      )}
      {user && (
        <p role="status" className="mb-4 rounded-sm bg-brand-50 px-3 py-2 text-sm text-brand-900 ring-1 ring-brand-150 ring-inset">
          You are signed in to a customer account. Sign in with an admin account to continue.
        </p>
      )}
      <ActionForm action={adminSignIn} className="space-y-1">
        <Field label="Email" name="email" type="email" autoComplete="username" placeholder="Enter your email" required />
        <PasswordField label="Password" name="password" autoComplete="current-password" placeholder="••••••" required />
        <div className="flex justify-end pb-3 text-xs">
          <Link className="text-brand-600 hover:underline" href="/admin/forgot-password">Forgot password</Link>
        </div>
        <FormMessage />
        <div className="-mx-5 mt-4 border-t border-line px-5 pt-5">
          <SubmitButton className="h-12 w-full">Confirm</SubmitButton>
        </div>
      </ActionForm>
      <p className="mt-6 text-center text-xs text-muted">Admin accounts are created by the platform team. There is no public sign-up.</p>
    </>
  );
}
