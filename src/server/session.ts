import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";
import { supabaseServer } from "@/lib/supabase";
import { db } from "./db";
import { profiles, type Profile } from "./db/schema";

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
  await db()
    .insert(profiles)
    .values({
      id: user.id,
      email: user.email,
      firstName: String(meta.first_name ?? "").slice(0, 80),
      lastName: String(meta.last_name ?? "").slice(0, 80),
    })
    .onConflictDoNothing();
  const [created] = await db().select().from(profiles).where(eq(profiles.id, user.id));
  return created;
});

/** Every page and action in the signed-in area starts here. */
export async function requireUser(): Promise<Profile> {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}
