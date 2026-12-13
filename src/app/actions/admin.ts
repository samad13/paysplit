"use server";

import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/form";
import { MAX_AMOUNT_MINOR, parseAmountToMinor } from "@/lib/money";
import { passwordSchema } from "@/lib/passwords";
import { passwordMatches, supabaseServer } from "@/lib/supabase";
import { runAdminAction } from "@/server/action";
import { runAdminPayIn } from "@/server/admin";
import { db } from "@/server/db";
import { profiles } from "@/server/db/schema";
import { maskEmail, sendTestEmail } from "@/server/email";
import { env } from "@/server/env";
import { removeProfilePhoto, saveProfilePhoto } from "@/server/photos";
import { clearRecovery, hasRecovery } from "@/server/recovery";
import { requireAdmin } from "@/server/session";
import { audit, rateLimit, UserError } from "@/server/support";

/*
 * Admin actions. Every one that needs a session goes through runAdminAction
 * or requireAdmin, which read the role from the database and answer a
 * customer session with 403. Every one writes to the audit log.
 */

const email = z.email("Enter a valid email address").trim().toLowerCase();

async function clientIp() {
  const forwarded = (await headers()).get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}

function fieldErrors(issues: z.core.$ZodIssue[]): FormState {
  const errors: Record<string, string> = {};
  for (const issue of issues) errors[String(issue.path[0] ?? "form")] ??= issue.message;
  return { error: "Please check the highlighted fields.", fieldErrors: errors };
}

async function guard(run: () => Promise<FormState>): Promise<FormState> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
}

export async function adminSignIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z.object({ email, password: z.string().min(1, "Enter your password") }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fieldErrors(parsed.error.issues);
  return guard(async () => {
    await rateLimit(`admin-login:${parsed.data.email}:${await clientIp()}`, 5, 15 * 60);

    const supabase = await supabaseServer();
    const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
    const [profile] = data.user ? await db().select({ role: profiles.role }).from(profiles).where(eq(profiles.id, data.user.id)) : [];
    if (error || !data.user || profile?.role !== "admin") {
      // A customer's correct password must not leave a session behind here.
      if (data.user) await supabase.auth.signOut();
      await audit(db(), { userId: data.user?.id ?? null, action: "admin.login_failed", metadata: { reason: data.user ? "not_admin" : "bad_credentials" } });
      return { error: "Incorrect email or password, or this account does not have admin access." };
    }
    await audit(db(), { userId: data.user.id, action: "admin.login" });
    redirect("/admin");
  });
}

export async function adminSignOut() {
  const admin = await requireAdmin();
  await audit(db(), { userId: admin.id, action: "admin.logout" });
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/admin/login");
}

/**
 * Supabase's reset flow, sent only to admin accounts. The answer is the same
 * whether or not the address belongs to an admin.
 */
export async function requestAdminPasswordReset(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = email.safeParse(formData.get("email"));
  if (!parsed.success) return { error: "Enter a valid email address." };
  return guard(async () => {
    await rateLimit(`admin-reset:${parsed.data}`, 3, 15 * 60);
    const [admin] = await db().select({ id: profiles.id }).from(profiles).where(and(eq(profiles.email, parsed.data), eq(profiles.role, "admin")));
    if (admin) {
      const supabase = await supabaseServer();
      await supabase.auth.resetPasswordForEmail(parsed.data, { redirectTo: `${env().NEXT_PUBLIC_APP_URL}/auth/confirm?next=/admin/reset-password` });
      await audit(db(), { userId: admin.id, action: "admin.password_reset_requested" });
    }
    return { ok: true, message: "If that is an admin account, a reset link is on its way." };
  });
}

const newPassword = z
  .object({ password: passwordSchema, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });

async function setPassword(adminId: string, password: string, action: string): Promise<FormState> {
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.code === "same_password" ? "Choose a password you have not used before." : "We could not update the password. Please try again." };
  await audit(db(), { userId: adminId, action });
  return { ok: true, message: "Password updated." };
}

/** After the emailed reset link has signed the admin in. Only with a fresh reset link (server/recovery.ts). */
export async function adminResetPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAdminAction(formData, newPassword, async (admin, input) => {
    if (!(await hasRecovery(admin.id))) return { error: "Your reset link has expired. Request a new one." };
    const result = await setPassword(admin.id, input.password, "admin.password_reset");
    if (result.ok) await clearRecovery();
    return result;
  });
}

/** From Settings: the current password is checked first. */
export async function adminChangePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const schema = z
    .object({ currentPassword: z.string().min(1, "Enter your current password"), password: passwordSchema, confirmPassword: z.string() })
    .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });
  return runAdminAction(formData, schema, async (admin, input) => {
    await rateLimit(`admin-password:${admin.id}`, 5, 15 * 60);
    if (!(await passwordMatches(admin.email, input.currentPassword))) {
      await audit(db(), { userId: admin.id, action: "admin.password_change_failed" });
      return { error: "Please check the highlighted fields.", fieldErrors: { currentPassword: "That is not your current password" } };
    }
    return setPassword(admin.id, input.password, "admin.password_changed");
  });
}

export async function saveAdminProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const name = z.string().trim().min(1, "Required").max(80);
  const schema = z.object({
    firstName: name,
    lastName: name,
    phone: z
      .string()
      .transform((v) => v.replace(/[\s()-]/g, ""))
      .refine((v) => v === "" || /^\+?\d{7,15}$/.test(v), "Enter a phone number, e.g. +2348012345678")
      .transform((v) => v || null),
  });
  return runAdminAction(formData, schema, async (admin, input) => {
    await db().update(profiles).set(input).where(eq(profiles.id, admin.id));
    await audit(db(), { userId: admin.id, action: "admin.profile_updated" });
    revalidatePath("/admin", "layout");
    return { ok: true, message: "Details saved." };
  });
}

/** FR-31: send a test salary to a verified user and split it. */
export async function adminPayIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const schema = z.object({
    userId: z.uuid(),
    amount: z.string().transform((value, ctx) => {
      const minor = parseAmountToMinor(value);
      if (minor === null || minor <= 0 || minor > MAX_AMOUNT_MINOR) {
        ctx.addIssue({ code: "custom", message: "Enter a salary amount, e.g. 600000" });
        return z.NEVER;
      }
      return minor;
    }),
  });
  return runAdminAction(formData, schema, async (admin, input) => {
    await rateLimit(`admin-payin:${admin.id}`, 30, 60 * 60);
    const { runId } = await runAdminPayIn({ adminId: admin.id, userId: input.userId, amountMinor: input.amount });
    revalidatePath("/admin", "layout");
    redirect(`/admin/payins/${runId}`);
  });
}

/** The admin's own profile photo, from admin Settings (same processing as customers'). */
export async function adminUploadPhoto(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAdminAction(formData, z.object({}), async (admin) => {
    const file = formData.get("photo");
    if (!(file instanceof File) || file.size === 0) throw new UserError("Choose a photo to upload.");
    await rateLimit(`photo:${admin.id}`, 20, 60 * 60);
    await saveProfilePhoto(admin.id, Buffer.from(await file.arrayBuffer()));
    revalidatePath("/admin", "layout");
    return { ok: true, message: "Profile photo updated." };
  });
}

export async function adminRemovePhoto(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAdminAction(formData, z.object({}), async (admin) => {
    await removeProfilePhoto(admin.id);
    revalidatePath("/admin", "layout");
    return { ok: true, message: "Profile photo removed." };
  });
}

/**
 * Admin settings: send a test email to any address, to check the SMTP setup.
 * Shows the SMTP server's exact error when it fails. Audited either way.
 */
export async function adminSendTestEmail(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAdminAction(formData, z.object({ to: email }), async (admin, input) => {
    await rateLimit(`test-email:${admin.id}`, 10, 60 * 60);
    const result = await sendTestEmail(input.to, admin.email);
    await audit(db(), {
      userId: admin.id,
      action: "admin.test_email",
      metadata: { to: maskEmail(input.to), ok: result.ok, ...(result.ok ? {} : { error: result.skipped ? result.reason : result.error }) },
    });
    if (result.ok) return { ok: true, message: `Test email sent to ${input.to}. Check that inbox (and its spam folder).` };
    if (result.skipped) return { error: `Email is not configured: ${result.reason}. Set it in the environment variables, then redeploy.` };
    return { error: `The SMTP server refused the email: ${result.error}` };
  });
}
