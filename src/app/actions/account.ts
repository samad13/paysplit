"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/lib/form";
import { MAX_AMOUNT_MINOR, parseAmountToMinor } from "@/lib/money";
import { returnPath, runAction } from "@/server/action";
import { db } from "@/server/db";
import { notifications, profiles } from "@/server/db/schema";
import { provisionCollectionAccount, submitKyc } from "@/server/kyc";
import { removeProfilePhoto, saveProfilePhoto } from "@/server/photos";
import { SUPPORTED_COUNTRIES } from "@/server/providers";
import { requireUser } from "@/server/session";
import { audit, rateLimit, UserError } from "@/server/support";

const name = z.string().trim().min(1, "Required").max(80);
/** Nigerian mobile numbers, accepted as 080..., 80... or +23480..., stored as +234XXXXXXXXXX. */
const nigerianPhone = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, "").replace(/^(\+?234|0)/, ""))
  .refine((v) => /^[789][01]\d{8}$/.test(v), "Enter a valid Nigerian mobile number")
  .transform((v) => `+234${v}`);

export async function saveProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const schema = z.object({
    firstName: name,
    lastName: name,
    country: z.enum(SUPPORTED_COUNTRIES.map((c) => c.code)),
    phone: nigerianPhone,
  });
  return runAction(formData, schema, async (user, input) => {
    // Once verified, the name is the one on the ID and can no longer be edited.
    const locked = user.kycStatus === "approved";
    await db()
      .update(profiles)
      .set(locked ? { phone: input.phone } : input)
      .where(eq(profiles.id, user.id));
    await audit(db(), { userId: user.id, action: "profile.updated" });
    revalidatePath("/", "layout");
    return { ok: true, message: "Profile saved." };
  });
}

/** Salary income source: who pays, roughly how much, and on which day. Used for reminders and previews only. */
export async function saveIncome(_prev: FormState, formData: FormData): Promise<FormState> {
  const schema = z.object({
    employer: z.string().trim().max(80).optional().transform((v) => v || null),
    expectedSalary: z
      .string()
      .optional()
      .transform((value, ctx) => {
        if (!value?.trim()) return null;
        const minor = parseAmountToMinor(value);
        if (minor === null || minor <= 0 || minor > MAX_AMOUNT_MINOR) {
          ctx.addIssue({ code: "custom", message: "Enter your monthly salary, e.g. 850000" });
          return z.NEVER;
        }
        return minor;
      }),
    salaryDay: z.coerce.number().int().min(1, "Choose a day from 1 to 31").max(31, "Choose a day from 1 to 31"),
  });
  return runAction(formData, schema, async (user, input) => {
    await db()
      .update(profiles)
      .set({ employer: input.employer, expectedSalaryMinor: input.expectedSalary, salaryDay: input.salaryDay })
      .where(eq(profiles.id, user.id));
    revalidatePath("/", "layout");
    const next = returnPath(formData, "");
    if (next) redirect(next);
    return { ok: true, message: "Salary details saved." };
  });
}

export async function saveNotifications(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, z.object({ notifyEmail: z.string().optional() }), async (user, input) => {
    await db().update(profiles).set({ notifyEmail: input.notifyEmail === "on" }).where(eq(profiles.id, user.id));
    revalidatePath("/", "layout");
    return { ok: true, message: "Notification settings saved." };
  });
}

export async function verifyIdentity(_prev: FormState, formData: FormData): Promise<FormState> {
  const schema = z.object({
    idType: z.string().min(1, "Choose an ID type"),
    idNumber: z.string().trim().regex(/^\d{6,20}$/, "Enter the digits of your ID number"),
    // A JPEG data URL from the camera; capped well below the request limit.
    selfie: z.string().startsWith("data:image/jpeg;base64,", "Take a selfie to continue").max(900_000, "The selfie is too large. Please retake it."),
    consent: z.literal("on", "Please confirm you consent to this check"),
  });
  return runAction(formData, schema, async (user, input) => {
    const result = await submitKyc(user.id, {
      idType: input.idType,
      idNumber: input.idNumber,
      selfieBase64: input.selfie.slice("data:image/jpeg;base64,".length),
    });
    revalidatePath("/", "layout");
    if (result.status === "approved") return { ok: true, message: result.message };
    return { error: result.message };
  });
}

export async function retryAccountProvisioning(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, z.object({}), async (user) => {
    await provisionCollectionAccount(user.id);
    revalidatePath("/", "layout");
  });
}

export async function markNotificationsRead(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, z.object({}), async (user) => {
    await db().update(notifications).set({ readAt: new Date() }).where(eq(notifications.userId, user.id));
    revalidatePath("/", "layout");
  });
}

/** Marks one of the signed-in user's notifications read; returns its link, or null if it is not theirs. */
async function readNotification(formData: FormData) {
  const user = await requireUser();
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return null;
  const [row] = await db()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.id, id.data), eq(notifications.userId, user.id)))
    .returning({ link: notifications.link });
  revalidatePath("/", "layout");
  return row ?? null;
}

/** "View" on the dashboard card: mark it read, then open what it points to. */
export async function openNotification(formData: FormData) {
  const row = await readNotification(formData);
  const link = row?.link;
  const internal = link && link.startsWith("/") && !link.startsWith("//") && link !== "/dashboard";
  redirect(internal ? link : "/notifications");
}

/** The close button on the dashboard card: mark it read and stay on the dashboard. */
export async function dismissNotification(formData: FormData) {
  await readNotification(formData);
}

export async function uploadProfilePhoto(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, z.object({}), async (user) => {
    const file = formData.get("photo");
    if (!(file instanceof File) || file.size === 0) throw new UserError("Choose a photo to upload.");
    await rateLimit(`photo:${user.id}`, 20, 60 * 60);
    await saveProfilePhoto(user.id, Buffer.from(await file.arrayBuffer()));
    revalidatePath("/", "layout");
    return { ok: true, message: "Profile photo updated." };
  });
}

export async function deleteProfilePhoto(_prev: FormState, formData: FormData): Promise<FormState> {
  return runAction(formData, z.object({}), async (user) => {
    await removeProfilePhoto(user.id);
    revalidatePath("/", "layout");
    return { ok: true, message: "Profile photo removed." };
  });
}
