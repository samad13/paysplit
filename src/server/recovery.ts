import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { env } from "./env";

/**
 * Proof that this browser just opened a password-reset link. Setting a new
 * password without the current one is allowed only with it; everywhere else
 * the current password is required (FR-25). Without this, anyone holding a
 * session could change the password through the reset action.
 *
 * The marker is an httpOnly cookie bound to the user id, expiring after 15
 * minutes, signed with a key derived from a server secret. It is set only by
 * /auth/confirm after Supabase has verified the emailed link.
 */
const COOKIE = "ps_recovery";
const TTL_SECONDS = 15 * 60;

const sign = (payload: string) => createHmac("sha256", `paysplit-password-reset:${env().CRON_SECRET}`).update(payload).digest("base64url");

export async function markRecovery(userId: string) {
  const payload = `${userId}.${Date.now() + TTL_SECONDS * 1000}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: TTL_SECONDS,
  });
}

export async function hasRecovery(userId: string): Promise<boolean> {
  const value = (await cookies()).get(COOKIE)?.value;
  const [id, expires, signature] = value?.split(".") ?? [];
  if (!id || !expires || !signature || id !== userId || Number(expires) < Date.now()) return false;
  const expected = Buffer.from(sign(`${id}.${expires}`));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export async function clearRecovery() {
  (await cookies()).delete(COOKIE);
}
