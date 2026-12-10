import { eq } from "drizzle-orm";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import { supabaseServer } from "@/lib/supabase";
import { db } from "./db";
import { profiles, type Profile } from "./db/schema";
import { sendWelcome } from "./notify";

/**
 * The signed-in user, verified with the auth server on every request (not
 * just read from the cookie). The profile row is created on first sight.
 */
export const currentUser = cache(async (): Promise<Profile | null> => {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user?.email || !user.email_confirmed_at) return null;

  const [existing] = await db().select().from(profiles).where(eq(profiles.id, user.id));
  if (existing) return existing;

  const meta = user.user_metadata ?? {};
  const [inserted] = await db()
    .insert(profiles)
    .values({
      id: user.id,
      email: user.email,
      firstName: String(meta.first_name ?? "").slice(0, 80),
      lastName: String(meta.last_name ?? "").slice(0, 80),
    })
    .onConflictDoNothing()
    .returning({ id: profiles.id });
  // First sight of a verified email: the account really starts here.
  if (inserted) await sendWelcome(user.id);
  const [created] = await db().select().from(profiles).where(eq(profiles.id, user.id));
  return created;
});

/**
 * Every customer page and action starts here. Admin accounts have no
 * customer side (no salary account, wallets or rules), so they go to /admin.
 */
export async function requireUser(): Promise<Profile> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.role === "admin") redirect("/admin");
  return user;
}

/**
 * Every /admin page and admin action starts here, on the server. Signed-out
 * visitors go to the admin sign-in; a customer session gets 403 Forbidden.
 * The role comes from the database on every request, never from the cookie.
 */
export async function requireAdmin(): Promise<Profile> {
  const user = await currentUser();
  if (!user) redirect("/admin/login");
  if (user.role !== "admin") forbidden();
  return user;
}
