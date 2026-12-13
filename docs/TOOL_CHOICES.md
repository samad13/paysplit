# PaySplit: tool choices

What I used to build PaySplit and why. Everything here is on a free tier and needed no card.

## Summary

| Need | Choice | Main reason |
| --- | --- | --- |
| Language | TypeScript (strict) | One language across UI, API and database types |
| Web + API | Next.js 16 (App Router), React 19 | One deployable; server components and server actions keep data access on the server |
| Styling | Tailwind CSS 4 | Design tokens in one file, so matching Figma is a token change |
| Database | PostgreSQL on Supabase | Real transactions, row locks, unique constraints and triggers, which the money logic depends on |
| Data access | Drizzle ORM + postgres.js | Typed SQL, real multi-statement transactions, plain SQL migrations |
| Authentication | Supabase Auth | Real provider for sign-up, email verification, sessions and password reset |
| KYC | Dojah (sandbox) | BVN/NIN with selfie match and liveness, for Nigerian users |
| Payments | Paystack (test mode) | Dedicated virtual accounts, account resolution, transfers and signed webhooks in one sandbox |
| Email | ZeptoMail over SMTP (nodemailer) | Delivers to every user from a verified domain; the same SMTP settings serve Supabase Auth's emails |
| Hosting + scheduler | Vercel + Vercel Cron | Free, first-class Next.js support, cron included |
| Validation | Zod | One schema validates input and gives the handler its types |
| Tests | Vitest + PGlite | Runs the real migrations in an in-process Postgres, so tests need no accounts |

## Why each one

### TypeScript, Next.js and React
The brief is one product owned end to end by one person in a week. A single Next.js app removes a whole class of integration work: there is no separate API to version, no CORS, one deployment, and types flow from the database schema to the form. Server components read data directly; server actions are the write API. Nothing sensitive reaches the browser, because the browser never talks to the database or to a provider.

The cost is that there is no standalone REST API for a mobile client. I accepted that for this brief. The domain logic lives in `src/server` with no dependency on Next.js, so route handlers exposing it as a public API could be added without touching the logic.

*Considered:* a separate Express or NestJS API with a Vite front end. It gives a cleaner public API, but two deployments and a free back-end host that sleeps would have cost time better spent on the money logic.

### PostgreSQL (Supabase) with Drizzle
The hard requirements are database problems. "Never double-run a pay cycle" is a `UNIQUE` constraint. "Never pay twice" is a compare-and-set update. "Amounts always add up" is a double-entry ledger, with triggers that make it append-only and reject unbalanced journals. "Safe under concurrency" is `SELECT ... FOR UPDATE`. A relational database with real transactions was not optional.

I connect with Drizzle over a direct Postgres connection instead of Supabase's JavaScript data client, because that client goes through a REST layer that cannot hold a multi-statement transaction open, and every money movement here needs one. Drizzle stays close to SQL, which makes the money queries easy to review, and its migrations are plain SQL files I can read and extend (the triggers and row-level-security statements are hand-written).

Supabase was chosen over a standalone Postgres host because it also provides authentication, so one account and one free project cover both.

*Considered:* Prisma (heavier in serverless, weaker for hand-written SQL and locking); Neon (equally good Postgres, but then auth needs a second service).

### Supabase Auth
The brief requires authentication against a real provider. Supabase Auth gives email verification, password reset, secure cookie sessions and its own rate limiting. I use it for identity only. Authorisation is mine: every query is scoped by the verified user id on the server, and row level security is enabled with no policies so the public keys cannot reach any table.

*Considered:* Clerk (good, but a third account and its own user store to keep in sync); building password auth by hand (not something to hand-roll in a week for a money app).

### Dojah
I am building the Nigerian path, which needs NIN or BVN plus liveness. Dojah's sandbox offers a liveness endpoint and BVN/NIN lookup with selfie matching over a plain REST API, with fixed test identities. I chose the API over Dojah's hosted widget so the flow matches the Figma screens and so the provider sits behind my own `VerificationProvider` interface.

*Considered:* Smile ID and Prembly offer similar checks; Dojah's sandbox was the quickest to get working without a sales conversation.

### Paystack
Paystack's test mode covers every payment need in one place: a dedicated virtual account per customer (the collection account), bank account name resolution (so users confirm who they are paying), transfers with a caller-supplied reference that acts as an idempotency key, a verify endpoint for reconciliation, and HMAC-signed webhooks. Having the pay-in and the payout on one provider also means one float to reconcile against.

*Considered:* Flutterwave (comparable; I found Paystack's test tooling and webhook behaviour better documented); Mono/Okra (bank linking, which the PRD puts out of scope for v1).

### ZeptoMail over SMTP (moved from Resend)
I started with Resend: one HTTP call per email and a generous free tier. But without a verified domain, Resend's shared test sender (`onboarding@resend.dev`) only delivers to the address that owns the Resend account. In practice only I received PaySplit's emails, which breaks the brief's requirement that users are notified by email.

ZeptoMail is a transactional email service with a domain (`talentnation.ai`) already verified, so mail reaches any recipient. I connect over plain SMTP with nodemailer rather than a vendor SDK, which has two benefits:

- The same host, port, username and password also go into Supabase's custom SMTP settings, so sign-up verification and password-reset emails reach every user too, from the same sender, without Supabase's built-in rate limit.
- SMTP is a standard, so moving to another provider later is a change of environment variables, not code.

What did not change: notifications are written to the database first with a de-duplication key, then emailed, so a repeated provider event cannot send the same email twice. Every send is awaited, so Vercel does not stop the function before the message is handed over. A failed send is logged (recipient masked, no password or message body) and can never fail or roll back a money movement. An admin can send a test email from the console to see the SMTP server's exact answer.

*Considered:* verifying a domain in Resend (would also work, but the domain is already verified in ZeptoMail, and Supabase's emails would still need SMTP credentials set up separately); Supabase's built-in sender only (rate limited to a few emails an hour, auth emails only).

### Vercel and Vercel Cron
Free hosting built for Next.js, with preview deployments and encrypted environment variables. Vercel Cron triggers the daily reconciliation job. The free tier limits cron to once a day, which is why the split is driven by the pay-in webhook and the cron job is a safety net, not the trigger.

*Considered:* Render and Railway (free instances sleep, which is bad for receiving webhooks).

### Zod
Every server action and query string is parsed by a schema before anything else runs. The same schema gives the handler its TypeScript types, so validation and types cannot drift apart.

### Vitest and PGlite
The properties that matter are properties of the database: constraints, locks, triggers. Mocking the database would test nothing. PGlite is real Postgres compiled to WebAssembly, so the tests apply the real migrations and exercise the real constraints, in memory, in seconds, with no account or Docker. The payment provider is replaced by a fake that keeps its own record of transfers by reference, which lets the tests assert what would actually have been paid: timeouts, duplicate webhooks, out-of-order events and retries.

## AI assistance
I used Claude Code as a pair programmer for scaffolding and implementation. The architecture, the money model and the trade-offs above are decisions I made and can explain, and I reviewed and tested the code it produced.
