import { drizzle } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import postgres from "postgres";
import { env } from "../env";
import * as schema from "./schema";

/** Driver-agnostic handle: postgres.js in the app, PGlite in tests. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const globalForDb = globalThis as unknown as { __paysplitDb?: Db };

/**
 * Lazily connect through Supabase's session pooler (port 5432). Its transaction
 * pooler (port 6543) stalled queries mid-flight, so it is not used. The session
 * pooler allows 15 clients in all, so each process keeps very few connections
 * (postgres.js pipelines parallel queries over them) and closes idle ones.
 * `prepare: false` keeps the app working through either pooler.
 */
export function db(): Db {
  if (!globalForDb.__paysplitDb) {
    const client = postgres(env().DATABASE_URL, {
      prepare: false,
      max: process.env.VERCEL ? 2 : 3,
      idle_timeout: 20,
      max_lifetime: 60 * 5,
      connect_timeout: 15,
    });
    globalForDb.__paysplitDb = drizzle(client, { schema }) as unknown as Db;
  }
  return globalForDb.__paysplitDb;
}

/** Tests swap in an in-memory database. */
export function setDb(instance: Db) {
  globalForDb.__paysplitDb = instance;
}

export { schema };
