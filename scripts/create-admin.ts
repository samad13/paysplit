import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import postgres from "postgres";

/**
 * Create an admin account. Admins never come from public sign-up.
 *
 *   npm run admin:create -- --email admin@example.com --first-name Ada --last-name Obi
 *
 * The password comes from ADMIN_PASSWORD, or a strong one is generated and
 * printed once. If the email already has a login, that account is made an
 * admin (and its password is changed only when ADMIN_PASSWORD is set).
 *
 * Needs SUPABASE_SERVICE_ROLE_KEY in .env.local. Only this script reads it.
 */
const { values } = parseArgs({
  options: {
    email: { type: "string" },
    "first-name": { type: "string", default: "" },
    "last-name": { type: "string", default: "" },
  },
});

function fail(message: string): never {
  console.error(`admin:create: ${message}`);
  process.exit(1);
}

async function findUser(supabase: SupabaseClient, email: string): Promise<User | null> {
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) fail(`could not list users: ${error.message}`);
    const match = data.users.find((u) => u.email?.toLowerCase() === email);
    if (match) return match;
    if (data.users.length < 1000) return null;
  }
}

async function main() {
  const email = values.email?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail("pass --email you@example.com");
  const firstName = values["first-name"]!.trim().slice(0, 80);
  const lastName = values["last-name"]!.trim().slice(0, 80);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  if (!url || !databaseUrl) fail("NEXT_PUBLIC_SUPABASE_URL and DATABASE_URL must be set in .env.local");
  if (!serviceKey) fail("SUPABASE_SERVICE_ROLE_KEY must be set in .env.local (Supabase > Project Settings > API keys)");

  const given = process.env.ADMIN_PASSWORD;
  if (given && !(given.length >= 8 && /[a-z]/.test(given) && /[A-Z]/.test(given) && /\d/.test(given))) {
    fail("ADMIN_PASSWORD needs 8+ characters with upper and lower case letters and a number");
  }
  const password = given ?? `Ps-${randomBytes(12).toString("base64url")}9a`;

  const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let user = await findUser(supabase, email);
  const existed = Boolean(user);
  if (user) {
    const { error } = await supabase.auth.admin.updateUserById(user.id, { email_confirm: true, ...(given ? { password } : {}) });
    if (error) fail(`could not update the existing login: ${error.message}`);
    console.log(`A login for ${email} already exists; making it an admin.`);
  } else {
    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { first_name: firstName, last_name: lastName },
    });
    if (error || !data.user) fail(`could not create the login: ${error?.message ?? "unknown error"}`);
    user = data.user;
  }

  const sql = postgres(databaseUrl, { max: 1, prepare: false });
  try {
    await sql`
      insert into profiles (id, email, first_name, last_name, role)
      values (${user.id}, ${email}, ${firstName}, ${lastName}, 'admin')
      on conflict (id) do update set role = 'admin',
        first_name = coalesce(nullif(${firstName}, ''), profiles.first_name),
        last_name = coalesce(nullif(${lastName}, ''), profiles.last_name)`;
    await sql`insert into audit_logs (user_id, action, entity_id) values (${user.id}, 'admin.created', ${user.id})`;
  } finally {
    await sql.end();
  }

  console.log(`Admin ready: ${email}`);
  if (!given && existed) console.log("Existing password kept. Set ADMIN_PASSWORD to change it, or use 'Forgot password' on /admin/login.");
  // Printed once, only to the terminal of whoever ran the script.
  if (!given && !existed) console.log(`Temporary password: ${password}\nSign in at /admin/login and change it under Settings.`);
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
