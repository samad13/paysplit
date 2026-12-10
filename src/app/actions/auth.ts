"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/form";
import { passwordSchema } from "@/lib/passwords";
import { passwordMatches, supabaseServer } from "@/lib/supabase";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { notify } from "@/server/notify";
import { clearRecovery, hasRecovery } from "@/server/recovery";
import { audit, rateLimit, UserError } from "@/server/support";

const password = passwordSchema;
const email = z.email("Enter a valid email address").trim().toLowerCase();

async function clientIp() {
  const forwarded = (await headers()).get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}

function fail(error: unknown, issues?: z.core.$ZodIssue[]): FormState {
  if (issues) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of issues) fieldErrors[String(issue.path[0] ?? "form")] ??= issue.message;
    return { error: "Please check the highlighted fields.", fieldErrors };
  }
  if (error instanceof UserError) return { error: error.message };
  throw error;
}

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({
      firstName: z.string().trim().min(1, "Enter your first name").max(80),
      lastName: z.string().trim().min(1, "Enter your last name").max(80),
      email,
      password,
      confirmPassword: z.string(),
    })
    .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(null, parsed.error.issues);

  try {
    await rateLimit(`signup:${await clientIp()}`, 10, 60 * 60);
  } catch (error) {
    return fail(error);
  }

  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { first_name: parsed.data.firstName, last_name: parsed.data.lastName },
      emailRedirectTo: `${env().NEXT_PUBLIC_APP_URL}/auth/confirm`,
    },
  });
  if (error && error.code !== "user_already_exists") {
    return { error: error.status === 429 ? "Too many sign-ups right now. Please try again in a few minutes." : "We could not create your account. Please try again." };
  }
  // Same response whether or not the address was already registered.
  return { ok: true, message: "Check your inbox. We sent a link to verify your email address.", data: { email: parsed.data.email } };
}

export async function resendVerification(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = email.safeParse(formData.get("email"));
  if (!parsed.success) return { error: "Enter a valid email address." };
  try {
    await rateLimit(`resend:${parsed.data}`, 3, 15 * 60);
  } catch (error) {
    return fail(error);
  }
  const supabase = await supabaseServer();
  await supabase.auth.resend({ type: "signup", email: parsed.data, options: { emailRedirectTo: `${env().NEXT_PUBLIC_APP_URL}/auth/confirm` } });
  return { ok: true, message: "If that address needs verifying, a new link is on its way.", data: { email: parsed.data } };
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z.object({ email, password: z.string().min(1, "Enter your password") }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(null, parsed.error.issues);
  try {
    await rateLimit(`login:${parsed.data.email}:${await clientIp()}`, 8, 15 * 60);
  } catch (error) {
    return fail(error);
  }

  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    if (error?.code === "email_not_confirmed") {
      return { error: "Verify your email address first. Check your inbox for the link.", data: { email: parsed.data.email, unverified: "1" } };
    }
    return { error: "Incorrect email or password." };
  }

  await audit(db(), { userId: data.user.id, action: "auth.login" });
  await notify({
    userId: data.user.id,
    type: "security",
    title: "New sign-in to your PaySplit account",
    body: "Your account was just signed in to. If this was not you, reset your password now.",
    link: "/settings",
    dedupeKey: `login:${data.user.id}:${new Date().toISOString().slice(0, 10)}`,
    mandatory: true,
  });
  redirect("/dashboard");
}

export async function signOut() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = email.safeParse(formData.get("email"));
  if (!parsed.success) return { error: "Enter a valid email address." };
  try {
    await rateLimit(`reset:${parsed.data}`, 3, 15 * 60);
  } catch (error) {
    return fail(error);
  }
  const supabase = await supabaseServer();
  await supabase.auth.resetPasswordForEmail(parsed.data, { redirectTo: `${env().NEXT_PUBLIC_APP_URL}/auth/confirm?next=/reset-password` });
  return { ok: true, message: "If an account exists for that address, a reset link is on its way." };
}

async function passwordChanged(userId: string) {
  await audit(db(), { userId, action: "auth.password_changed" });
  await notify({
    userId,
    type: "security",
    title: "Your PaySplit password was changed",
    body: "Your password was just changed. If this was not you, reset it immediately.",
    link: "/settings",
    dedupeKey: `password:${userId}:${Date.now()}`,
    mandatory: true,
  });
}

const newPassword = z
  .object({ password, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });

/**
 * The reset-password page. Allowed only right after a verified reset link
 * (server/recovery.ts); a session alone is not enough.
 */
export async function updatePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = newPassword.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(null, parsed.error.issues);

  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user || !(await hasRecovery(data.user.id))) return { error: "Your reset link has expired. Request a new one." };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: error.code === "same_password" ? "Choose a password you have not used before." : "We could not update your password. Please try again." };

  await clearRecovery();
  await passwordChanged(data.user.id);
  return { ok: true, message: "Password updated." };
}

/** FR-25: Settings. The current password is checked before anything changes. */
export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const schema = z
    .object({ currentPassword: z.string().min(1, "Enter your current password"), password, confirmPassword: z.string() })
    .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(null, parsed.error.issues);

  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user?.email) return { error: "Your session has expired. Sign in again." };
  try {
    await rateLimit(`password:${data.user.id}`, 5, 15 * 60);
  } catch (error) {
    return fail(error);
  }
  if (!(await passwordMatches(data.user.email, parsed.data.currentPassword))) {
    await audit(db(), { userId: data.user.id, action: "auth.password_change_failed" });
    return { error: "Please check the highlighted fields.", fieldErrors: { currentPassword: "That is not your current password" } };
  }
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: error.code === "same_password" ? "Choose a password you have not used before." : "We could not update your password. Please try again." };

  await passwordChanged(data.user.id);
  return { ok: true, message: "Password updated." };
}
