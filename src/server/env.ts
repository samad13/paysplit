import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
  PAYSTACK_SECRET_KEY: z.string().startsWith("sk_test_", {
    message: "PaySplit only runs against Paystack test mode (sk_test_...)",
  }),
  DOJAH_APP_ID: z.string().min(1),
  DOJAH_SECRET_KEY: z.string().min(1),
  DOJAH_BASE_URL: z.url().default("https://sandbox.dojah.io"),
  /**
   * Email goes out over SMTP (ZeptoMail: smtp.zeptomail.com, user "emailapikey").
   * Port 465 uses SSL; 587 uses STARTTLS. Without host, user, password and
   * sender, emails are skipped and logged (see server/email.ts).
   */
  SMTP_HOST: z.string().trim().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(465),
  SMTP_USER: z.string().trim().min(1).optional(),
  SMTP_PASS: z.string().min(1).optional(),
  /** e.g. "PaySplit <paysplit@talentnation.ai>". Must be an address on the verified domain. */
  EMAIL_FROM: z.string().trim().min(1).optional(),
  /** Where the public contact form's messages are emailed. Unset: the form says it is unavailable. */
  SUPPORT_EMAIL: z.email().optional(),
  CRON_SECRET: z.string().min(16),
  /** Lets admins send test salary pay-ins. They still go through the signed webhook path. */
  ALLOW_SIMULATED_PAYIN: z.enum(["true", "false"]).default("false"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** Validated on first use, so a missing secret fails loudly instead of half-working. */
export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      throw new Error(`Invalid environment configuration: ${problems}`);
    }
    cached = parsed.data;
    warnAboutSender(cached.EMAIL_FROM);
  }
  return cached;
}

/** The only domain verified with the email provider. Other senders are rejected or land in spam. */
export const EMAIL_DOMAIN = "talentnation.ai";

/** The bare address in "Name <address>" or "address". */
export function senderAddress(from: string): string {
  return (from.match(/<([^>]+)>/)?.[1] ?? from).trim().toLowerCase();
}

function warnAboutSender(from: string | undefined) {
  if (!from) return;
  if (!senderAddress(from).endsWith(`@${EMAIL_DOMAIN}`)) {
    console.warn(
      JSON.stringify({
        level: "warn",
        event: "email.sender_not_verified",
        message: `EMAIL_FROM must be an address on @${EMAIL_DOMAIN}; emails from another domain will be rejected by the SMTP server.`,
      }),
    );
  }
}
