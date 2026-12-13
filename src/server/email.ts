import nodemailer from "nodemailer";
import { env } from "./env";
import { log } from "./support";

/**
 * All outgoing email, over SMTP (ZeptoMail in production).
 *
 * - Not configured (no host, user, password or sender): the email is skipped
 *   and logged, and the caller carries on.
 * - Never throws: an email problem must not fail a split, a transfer or a
 *   webhook. Failures are logged with the recipient masked; the password and
 *   the message body are never logged.
 * - Callers await it (or run it inside Next.js after()), so a serverless
 *   function is not frozen before the message is handed to the SMTP server.
 */
export type MailMessage = { to: string; subject: string; html: string; text: string; replyTo?: string };
export type MailResult = { ok: true } | { ok: false; skipped: true; reason: string } | { ok: false; skipped: false; error: string };

/** The part of a nodemailer transport we use, so tests can swap in a fake. */
export type MailTransport = { sendMail(message: Record<string, unknown>): Promise<unknown> };

let testTransport: MailTransport | null = null;
let cached: { key: string; transport: MailTransport } | null = null;

/** Tests only: route every email through this transport instead of SMTP. */
export function setMailTransport(transport: MailTransport | null) {
  testTransport = transport;
}

function settings() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM } = env();
  const missing = Object.entries({ SMTP_HOST, SMTP_USER, SMTP_PASS, EMAIL_FROM })
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (missing.length > 0) return { ready: false as const, missing };
  return { ready: true as const, host: SMTP_HOST!, port: SMTP_PORT, user: SMTP_USER!, pass: SMTP_PASS!, from: EMAIL_FROM! };
}

function transportFor(config: { host: string; port: number; user: string; pass: string }): MailTransport {
  if (testTransport) return testTransport;
  const key = `${config.host}:${config.port}:${config.user}`;
  if (!cached || cached.key !== key) {
    cached = {
      key,
      transport: nodemailer.createTransport({
        host: config.host,
        port: config.port,
        // 465: TLS from the first byte. 587: plain connection upgraded with STARTTLS, which is then required.
        secure: config.port === 465,
        requireTLS: config.port !== 465,
        auth: { user: config.user, pass: config.pass },
        // Keep a slow mail server from holding a webhook or cron run for long.
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
      }),
    };
  }
  return cached.transport;
}

/** "ada@example.com" -> "a***@example.com", for logs and the audit trail. */
export function maskEmail(address: string): string {
  const [local, domain] = address.split("@");
  if (!domain) return "***";
  return `${local.slice(0, 1)}***@${domain}`;
}

/** The SMTP server's own words (e.g. "Invalid login: 535 Authentication failed"), without anything secret. */
function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error).slice(0, 300);
  const code = (error as { code?: string }).code;
  return `${error.message}${code && !error.message.includes(code) ? ` (${code})` : ""}`.slice(0, 300);
}

/** Send one email. `context` names the kind of email in logs (e.g. "notification:salary_received"). */
export async function sendMail(message: MailMessage, context: string): Promise<MailResult> {
  const config = settings();
  if (!config.ready) {
    const reason = `${config.missing.join(", ")} not set`;
    log("warn", "email.skipped", { context, to: maskEmail(message.to), reason });
    return { ok: false, skipped: true, reason };
  }
  try {
    await transportFor(config).sendMail({
      from: config.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
      ...(message.replyTo ? { replyTo: message.replyTo } : {}),
    });
    log("info", "email.sent", { context, to: maskEmail(message.to) });
    return { ok: true };
  } catch (error) {
    const description = describeError(error);
    log("error", "email.failed", { context, to: maskEmail(message.to), error: description });
    return { ok: false, skipped: false, error: description };
  }
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** The admin console's "Send test email": proves the SMTP settings work end to end. */
export function sendTestEmail(to: string, requestedBy: string): Promise<MailResult> {
  const sentAt = new Date().toISOString();
  return sendMail(
    {
      to,
      subject: "PaySplit test email",
      html: `
    <div style="font-family:system-ui,Segoe UI,sans-serif;max-width:480px;margin:auto;color:#0f172a">
      <p style="font-weight:700;font-size:18px;color:#0b5d4b">PaySplit</p>
      <p>This is a test email from the PaySplit admin console, sent at ${escapeHtml(sentAt)} by ${escapeHtml(requestedBy)}.</p>
      <p>If you can read this, PaySplit's email settings work and users will receive their notifications.</p>
    </div>`,
      text: `This is a test email from the PaySplit admin console, sent at ${sentAt} by ${requestedBy}.\n\nIf you can read this, PaySplit's email settings work and users will receive their notifications.`,
    },
    "admin_test",
  );
}
