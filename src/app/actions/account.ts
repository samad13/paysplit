"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/lib/form";
import { runAction } from "@/server/action";
import { db } from "@/server/db";
import { notifications, profiles } from "@/server/db/schema";
import { provisionCollectionAccount, submitKyc } from "@/server/kyc";
import { SUPPORTED_COUNTRIES } from "@/server/providers";
import { audit } from "@/server/support";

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

export async function savePreferences(_prev: FormState, formData: FormData): Promise<FormState> {
  const schema = z.object({
    salaryDay: z.coerce.number().int().min(1, "Choose a day from 1 to 31").max(31, "Choose a day from 1 to 31"),
    notifyEmail: z.string().optional(),
  });
  return runAction(formData, schema, async (user, input) => {
    await db()
      .update(profiles)
      .set({ salaryDay: input.salaryDay, notifyEmail: input.notifyEmail === "on" })
      .where(eq(profiles.id, user.id));
    revalidatePath("/", "layout");
    return { ok: true, message: "Preferences saved." };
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
