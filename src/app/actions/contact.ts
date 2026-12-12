"use server";

import { headers } from "next/headers";
import { z } from "zod";
import type { FormState } from "@/lib/form";
import { sendContactMessage } from "@/server/notify";
import { log, rateLimit, UserError } from "@/server/support";

const schema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80, "Use 80 characters or fewer"),
  email: z.email("Enter a valid email address").trim().max(200),
  message: z.string().trim().min(10, "Write at least 10 characters").max(2000, "Use 2,000 characters or fewer"),
});

async function clientIp() {
  const forwarded = (await headers()).get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || "unknown";
}

/** The public contact form (no sign-in). Emailed to SUPPORT_EMAIL; rate limited per IP. */
export async function sendContact(_prev: FormState, formData: FormData): Promise<FormState> {
  // A field people never see: bots fill it in. Answer as if it worked.
  if (String(formData.get("company") ?? "") !== "") return { ok: true, message: "Thanks, your message has been sent. We'll reply by email." };

  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? "form")] ??= issue.message;
    return { error: "Please check the highlighted fields.", fieldErrors };
  }

  try {
    await rateLimit(`contact:${await clientIp()}`, 5, 60 * 60);
    const sent = await sendContactMessage({ name: parsed.data.name, email: parsed.data.email, body: parsed.data.message });
    if (!sent) return { error: "We couldn't send your message right now. Please try again later." };
    return { ok: true, message: "Thanks, your message has been sent. We'll reply by email." };
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    log("error", "contact.error", { error: error instanceof Error ? error.message : String(error) });
    return { error: "We couldn't send your message right now. Please try again later." };
  }
}
