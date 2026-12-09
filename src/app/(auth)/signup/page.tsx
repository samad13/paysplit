import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/session";
import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "Create account" };

export default async function SignUpPage() {
  if (await currentUser()) redirect("/dashboard");
  return (
    <>
      <h1>Create your account</h1>
      <p className="mt-1 mb-5 text-sm text-muted">Set your rules once. PaySplit routes your salary every pay cycle.</p>
      <SignUpForm />
      <p className="mt-5 text-sm">
        Already have an account? <Link className="link" href="/login">Sign in</Link>
      </p>
    </>
  );
}
