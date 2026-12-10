import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase";
import { markRecovery } from "@/server/recovery";

/** Landing point for email links: verify-email and password-reset. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  // Only ever redirect to a path on this site.
  const requested = searchParams.get("next") ?? "/dashboard?welcome=1";
  const next = requested.startsWith("/") && !requested.startsWith("//") ? requested : "/dashboard";

  const supabase = await supabaseServer();
  let ok = false;
  if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type) ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;

  // A verified reset link may set a new password without the old one (see server/recovery.ts).
  if (ok && (next === "/reset-password" || next === "/admin/reset-password")) {
    const { data } = await supabase.auth.getUser();
    if (data.user) await markRecovery(data.user.id);
  }

  const failed = next.startsWith("/admin/") ? "/admin/login?error=link" : "/login?error=link";
  return NextResponse.redirect(new URL(ok ? next : failed, origin));
}
