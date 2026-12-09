import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, type Db } from "./db";
import { auditLogs, rateLimits } from "./db/schema";

/**
 * References are lowercase alphanumerics and underscores, 16+ characters,
 * which is what Paystack requires of a transfer reference.
 */
export function newReference(prefix: "ps" | "ex"): string {
  return `${prefix}_${randomBytes(10).toString("hex")}`;
}

/** Structured, PII-free logging: ids and outcomes only. */
export function log(level: "info" | "warn" | "error", event: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({ level, event, at: new Date().toISOString(), ...fields });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export async function audit(
  tx: Db,
  entry: { userId: string | null; action: string; entityId?: string | null; metadata?: Record<string, unknown> },
) {
  await tx.insert(auditLogs).values({
    userId: entry.userId,
    action: entry.action,
    entityId: entry.entityId ?? null,
    metadata: entry.metadata ?? null,
  });
}

/** Thrown for problems the user can act on; the message is safe to display. */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}

/**
 * Fixed-window rate limit backed by Postgres, so it holds across serverless
 * instances. Throws a UserError when the limit is exceeded.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number) {
  const windowStart = new Date(Math.floor(Date.now() / (windowSeconds * 1000)) * windowSeconds * 1000);
  const [row] = await db()
    .insert(rateLimits)
    .values({ key, windowStart })
    .onConflictDoUpdate({
      target: [rateLimits.key, rateLimits.windowStart],
      set: { count: sql`${rateLimits.count} + 1` },
    })
    .returning({ count: rateLimits.count });
  if (row.count > limit) {
    throw new UserError("Too many attempts. Please wait a little and try again.");
  }
}
