import { drizzle } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import postgres from "postgres";
import { env } from "../env";
import * as schema from "./schema";

/** Driver-agnostic handle: postgres.js in the app, PGlite in tests. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const globalForDb = globalThis as unknown as { __paysplitDb?: Db };

/**
 * Lazily connect. `prepare: false` is required by Supabase's transaction
 * pooler (port 6543), which is what a serverless host should connect through.
 * Each Vercel instance keeps one connection, and idle connections are closed
 * after 20 seconds so they don't pile up against the pooler's client limit.
 */
export function db(): Db {
  if (!globalForDb.__paysplitDb) {
    const client = postgres(env().DATABASE_URL, {
      prepare: false,
      max: process.env.VERCEL ? 1 : 5,
      idle_timeout: 20,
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
