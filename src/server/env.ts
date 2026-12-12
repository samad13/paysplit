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
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("PaySplit <onboarding@resend.dev>"),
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
    cached = { ...parsed.data, NEXT_PUBLIC_APP_URL: appUrl(parsed.data.NEXT_PUBLIC_APP_URL) };
  }
  return cached;
}

/**
 * The public address used in email links (sign-up, password reset,
 * notifications). On Vercel, a missing or localhost value would send every
 * user to their own computer, so the project's production domain is used
 * instead, with a warning to set NEXT_PUBLIC_APP_URL properly.
 */
function appUrl(configured: string): string {
  const onVercel = process.env.VERCEL === "1";
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(configured);
  if (onVercel && production && isLocal) {
    console.warn(JSON.stringify({ level: "warn", event: "env.app_url_fallback", using: `https://${production}` }));
    return `https://${production}`;
  }
  return configured.replace(/\/$/, "");
}
