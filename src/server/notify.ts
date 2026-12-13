import { eq } from "drizzle-orm";
import { db } from "./db";
import { notifications, profiles } from "./db/schema";
import { escapeHtml, sendMail } from "./email";
import { env } from "./env";
import { log } from "./support";

export type NotificationInput = {
  userId: string;
  type:
    | "kyc_result"
    | "account_ready"
    | "salary_received"
    | "split_completed"
    | "transfer_success"
    | "transfer_failed"
    | "upcoming_split"
    | "welcome"
    | "monthly_summary"
    | "security";
  title: string;
  body: string;
  /** In-app path, e.g. /transactions/abc. */
  link?: string;
  /** Identifies the real-world event. A repeat with the same key is dropped. */
  dedupeKey: string;
  /** Security and compliance notices ignore the user's email preference. */
  mandatory?: boolean;
};

/**
 * Record an in-app notification and email it. Returns true when this is a
 * new notification, false for a repeat of the same event. Never throws: a notification
 * problem must not fail, or roll back, the money movement that caused it.
 */
export async function notify(input: NotificationInput): Promise<boolean> {
  try {
    const [created] = await db()
      .insert(notifications)
      .values({ userId: input.userId, type: input.type, title: input.title, body: input.body, link: input.link ?? null, dedupeKey: input.dedupeKey })
      .onConflictDoNothing({ target: notifications.dedupeKey })
      .returning({ id: notifications.id });
    if (!created) return false; // already notified for this event

    const [user] = await db()
      .select({ email: profiles.email, firstName: profiles.firstName, notifyEmail: profiles.notifyEmail })
      .from(profiles)
      .where(eq(profiles.id, input.userId));
    if (user && (user.notifyEmail || input.mandatory)) {
      await sendEmail({ to: user.email, subject: input.title, firstName: user.firstName, body: input.body, link: input.link, type: input.type });
    }
    return true;
  } catch (error) {
    log("error", "notify.failed", { type: input.type, userId: input.userId, error: String(error) });
    return false;
  }
}

/** FR-24: once per account, when the verified user is first seen. */
export function sendWelcome(userId: string) {
  return notify({
    userId,
    type: "welcome",
    title: "Welcome to PaySplit",
    body: "Your email is verified and your account is ready. Next, verify your identity to get your dedicated salary account, then add wallets, beneficiaries and split rules. Every salary that arrives is then split automatically.",
    link: "/verification",
    dedupeKey: `welcome:${userId}`,
  });
}

/** The notification email. Same content as before; only the transport changed (SMTP, see server/email.ts). */
async function sendEmail(mail: { to: string; subject: string; firstName: string; body: string; link?: string; type: string }) {
  const { NEXT_PUBLIC_APP_URL } = env();
  const url = mail.link ? `${NEXT_PUBLIC_APP_URL}${mail.link}` : NEXT_PUBLIC_APP_URL;
  const html = `
    <div style="font-family:system-ui,Segoe UI,sans-serif;max-width:480px;margin:auto;color:#0f172a">
      <p style="font-weight:700;font-size:18px;color:#0b5d4b">PaySplit</p>
      <p>Hi ${escapeHtml(mail.firstName || "there")},</p>
      <p>${escapeHtml(mail.body)}</p>
      <p><a href="${url}" style="display:inline-block;background:#0b5d4b;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Open PaySplit</a></p>
    </div>`;
  await sendMail({ to: mail.to, subject: mail.subject, html, text: `${mail.body}\n\n${url}` }, `notification:${mail.type}`);
}

/**
 * A message from the public contact form, emailed to SUPPORT_EMAIL with the
 * sender as reply-to. Returns false when email is not configured or the send
 * fails, so the form can say so instead of pretending it was sent.
 */
export async function sendContactMessage(message: { name: string; email: string; body: string }): Promise<boolean> {
  const { SUPPORT_EMAIL } = env();
  if (!SUPPORT_EMAIL) {
    log("warn", "contact.unavailable", { reason: "SUPPORT_EMAIL not set" });
    return false;
  }
  const html = `
    <div style="font-family:system-ui,Segoe UI,sans-serif;max-width:560px;margin:auto;color:#0f172a">
      <p style="font-weight:700;font-size:18px;color:#33a7f5">PaySplit contact form</p>
      <p><strong>From:</strong> ${escapeHtml(message.name)} &lt;${escapeHtml(message.email)}&gt;</p>
      <p style="white-space:pre-wrap">${escapeHtml(message.body)}</p>
    </div>`;
  const result = await sendMail(
    {
      to: SUPPORT_EMAIL,
      replyTo: message.email,
      subject: `Contact form: ${message.name}`.slice(0, 120),
      html,
      text: `From: ${message.name} <${message.email}>\n\n${message.body}`,
    },
    "contact",
  );
  return result.ok;
}
