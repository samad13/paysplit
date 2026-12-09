import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signIn } from "@/app/actions/auth";
import { ActionForm, Field, FormMessage, SubmitButton } from "@/components/form";
import { currentUser } from "@/server/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await currentUser()) redirect("/dashboard");
  const { error } = await searchParams;

  return (
    <>
      <h1>Sign in</h1>
      <p className="mt-1 mb-5 text-sm text-muted">Welcome back. Sign in to manage your salary splits.</p>
      {error === "link" && (
        <p role="alert" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          That link is invalid or has expired. Sign in, or request a new one.
        </p>
      )}
      <ActionForm action={signIn} className="space-y-3">
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <FormMessage />
        <SubmitButton className="w-full">Sign in</SubmitButton>
      </ActionForm>
      <div className="mt-5 flex justify-between text-sm">
        <Link className="link" href="/forgot-password">Forgot password?</Link>
        <Link className="link" href="/signup">Create an account</Link>
      </div>
    </>
  );
}
