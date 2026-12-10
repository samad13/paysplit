import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/session";
import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "Create account" };

export default async function SignUpPage() {
  if (await currentUser()) redirect("/dashboard");
  return <SignUpForm />;
}
