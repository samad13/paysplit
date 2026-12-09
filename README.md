# PaySplit

PaySplit routes a user's salary into savings wallets and transfers to other people, using rules the user sets once. Each user gets a dedicated collection account; when salary lands in it, the rules run automatically.

> Sandbox build for the Talent Nation Full Stack assessment. Every integration runs in test mode. No real money moves.

- **Live URL:** _add after deploying_
- **Demo video:** _add link_
- **Tool choices and reasoning:** [docs/TOOL_CHOICES.md](docs/TOOL_CHOICES.md)

## What it does

| Area | Behaviour |
| --- | --- |
| Accounts | Sign up, email verification, sign in, password reset and change (Supabase Auth). |
| KYC | BVN or NIN matched to a live selfie, plus a liveness check (Dojah sandbox). Unverified users can create wallets, beneficiaries and draft rules, but cannot activate rules, receive a salary account, or move money. The server enforces this, not the UI. |
| Collection account | A Paystack dedicated virtual account per verified user. A credit to it arrives as a signed webhook and triggers the split. |
| Destinations | Savings wallets (optional target) and beneficiaries (bank account resolved with Paystack before saving). |
| Split rules | Fixed amount or percentage, one rule per destination, priority 1 to 10, draft / active / paused. |
| Execution | Automatic on pay-in, manual "Run now" with a preview, and a daily catch-up job. One execution per salary payment, guaranteed by the database. |
| Records | Double-entry ledger, transaction history with search, filters and pagination, per-transaction detail, receipts, CSV and printable (PDF) statements, JSON data export. |
| Notifications | In-app and email (Resend): salary received, split result, receipt per transfer, failed transfer, KYC result, salary reminder, security alerts. |

## How the money is kept correct

These are the properties the assessment asks for, and where each one is enforced.

**Amounts are integers.** Money is stored and computed in kobo ([src/lib/money.ts](src/lib/money.ts)). Percentages are basis points. User input is parsed from text to kobo without passing through a float. A percentage share is rounded *down* to the kobo, so allocations can never exceed the salary; the unallocated fraction stays in the salary account.

**The allocation engine is a pure function.** [src/server/split/allocate.ts](src/server/split/allocate.ts) takes a salary, the funds available and the rules, and returns a plan. It runs rules by priority (ties: older rule first), takes percentages of the *original* salary, skips any rule it cannot fund in full (recording why) and carries on. The same function produces the "Run now" preview and the real run, so they cannot disagree.

**Balances are derived, never stored.** [src/server/ledger.ts](src/server/ledger.ts) is a double-entry ledger. Every movement is a journal whose debits equal its credits. Accounts: one `salary`, one `transfer_clearing` and one per wallet for each user, and a single system `provider_float` (cash held at Paystack). At all times the float equals the sum owed to users; `/api/health` checks this. Two database triggers ([drizzle/0001_guards.sql](drizzle/0001_guards.sql)) make the ledger append-only and reject any journal that does not balance at commit, so the invariant holds even if application code is wrong.

**A salary payment is split exactly once.** `split_executions.pay_in_id` is `UNIQUE`. The plan, the execution record, wallet movements and payout holds are written in one transaction under a per-user row lock ([src/server/split/execute.ts](src/server/split/execute.ts)). A duplicate webhook, the scheduler and a user pressing "Run now" at the same instant produce one execution.

**A beneficiary is never paid twice.** A payout ([src/server/transfers.ts](src/server/transfers.ts)) is: *hold* (salary → clearing, in the database), *dispatch* (call Paystack with our reference, which Paystack treats as an idempotency key), *settle* (clearing → float on success, clearing → salary on failure). Settlement is a compare-and-set on status, so duplicate or out-of-order webhooks settle once and a finished transfer never regresses. A timeout is treated as *unknown*, not failed: we ask Paystack what it has on record before doing anything else. A retry is a new attempt with a new reference and is only allowed once the previous attempt is confirmed failed.

**Webhooks are verified and idempotent.** HMAC-SHA512 over the raw body, constant-time compare. A pay-in is keyed on Paystack's reference (`UNIQUE`), so a redelivered event credits nothing.

**Reconciliation.** A daily job ([src/server/scheduler.ts](src/server/scheduler.ts)) checks every open transfer against Paystack's record, re-sends any the provider never received (same reference), and runs any split that should have run but did not.

## Architecture

One Next.js app (App Router): server components read, server actions write, a few route handlers serve machines.

```
src/
  lib/            money, dates, query filters (no I/O)
  server/
    db/           Drizzle schema and connection
    ledger.ts     double-entry ledger
    split/        allocate.ts (pure engine) · execute.ts · status.ts
    transfers.ts  payout state machine and reconciliation
    payins.ts     webhook entry point, pay-in recording
    kyc.ts        verification and account provisioning
    providers/    ports (types.ts) and adapters (paystack.ts, dojah.ts)
    scheduler.ts  daily job
    queries.ts    read models for pages
  app/
    (auth)/ (app)/ (print)/   pages
    actions/                  server actions (validated with zod)
    api/                      webhooks, cron, statements, export, health
drizzle/          SQL migrations
tests/            engine, money flow and read-model tests
```

**Provider-agnostic core.** The split engine, ledger and scheduler import only the interfaces in [src/server/providers/types.ts](src/server/providers/types.ts). Paystack and Dojah live behind `PaymentProvider` and `VerificationProvider`; [providers/index.ts](src/server/providers/index.ts) is the region router. Provider responses are normalised to one status set (`pending / success / failed / reversed` for transfers). Adding a market is a new adapter and one line in the router.

**Security.**
- Every page and action re-verifies the session with the auth server and scopes every query by that user id. Ids from the request are never trusted on their own.
- Row level security is enabled on every table with no policies, so the public Supabase keys can read and write nothing; all data access is server-side.
- Secrets are server-only and validated at startup ([src/server/env.ts](src/server/env.ts)); the app refuses a non-test Paystack key.
- PII: only the last 4 digits of the BVN/NIN are stored. The selfie goes straight to Dojah and is never stored or logged. Account numbers are masked by default. Logs carry ids and outcomes only.
- All input is validated with zod on the server. Auth, KYC, account lookup and money actions are rate limited in Postgres (works across serverless instances).
- Sensitive actions (logins, rule changes, disbursements, KYC results) are written to an audit log.
- Security headers and a locked-down Permissions-Policy are set in [next.config.ts](next.config.ts).

## Run it locally

Requires Node 20.9+. You need four free accounts; none needs a card.

1. **Supabase** — create a project. Copy the project URL and anon key (Settings → API) and the *transaction pooler* connection string (Settings → Database). Under Authentication → URL Configuration set the Site URL to `http://localhost:3000` and add `http://localhost:3000/auth/confirm` as a redirect URL. Keep "Confirm email" on.
2. **Paystack** — create an account and stay in **test mode**. Copy the test secret key. In Settings → Preferences turn **off** "Confirm transfers before sending" (OTP), or API transfers will wait forever. Set the webhook URL to `https://<your-host>/api/webhooks/paystack`.
3. **Dojah** — create a sandbox app; copy the App ID and secret key.
4. **Resend** — create an API key. (Optional locally; without it emails are skipped and logged.)

```bash
npm install
cp .env.example .env.local   # then fill it in
npm run db:migrate           # creates tables, triggers and RLS
npm run dev                  # http://localhost:3000
```

```bash
npm test            # 34 tests, no accounts needed (in-process Postgres + fake provider)
npm run typecheck
npm run lint
```

### Walking through the product

1. Sign up, click the link in the verification email, sign in.
2. **Verification**: enter country and phone, then choose BVN or NIN and take a selfie. Dojah sandbox test values: BVN `22222222222`, NIN `70123456789`.
3. Once approved, your salary account number appears on the dashboard.
4. Create a wallet and a beneficiary, and give each a rule (Split → New rule).
5. Pay salary in, either way:
   - the dashboard's **Send test salary** tool (needs `ALLOW_SIMULATED_PAYIN=true`). It builds the event Paystack sends for a dedicated-account credit, signs it with your secret key and passes it through the same webhook handler, so signature checking, idempotency and the split all run for real; or
   - Paystack's demo bank, sending to your dedicated account number. This needs the deployed webhook URL.
6. Watch the split run: Split → history, Transactions, and your notifications/email.

## Deploy (Vercel)

1. Import the repository into Vercel and add every variable from `.env.example`. Set `NEXT_PUBLIC_APP_URL` to the deployed URL and `CRON_SECRET` to a long random string.
2. Add `https://<your-app>/auth/confirm` to Supabase's redirect URLs and set the Site URL to the deployed URL.
3. Point the Paystack test webhook at `https://<your-app>/api/webhooks/paystack`.
4. `vercel.json` schedules the daily job (06:00 Lagos). Vercel sends `CRON_SECRET` as a bearer token.

Migrations are run from your machine with `npm run db:migrate`; they are not run during the build.

## Scope decisions

The timebox favours a smaller correct slice, so these were chosen deliberately:

- **Built from the PRD:** everything in "What it does" above, including wallet → salary moves (FR-11) and all the empty, loading and error states listed in the PRD.
- **Not built:** the admin dashboard (FR-29 to FR-33). The "send test salary" tool covers the pay-in testing need for a single user. MFA, push and SMS are also out.
- **PDF** receipts and statements are print-styled pages saved through the browser's print dialog, rather than server-generated files. CSV is generated server-side.
- **"Run now"** splits a salary payment that has not been split yet. It never re-splits money that an earlier run left in the salary account, because the PRD requires that allocated funds are never split again and "unallocated remainder" has no natural percentage base.
- **Fees** are zero throughout; the transaction view shows the fee line so the model is ready for them.
- **Monthly email summary** is not sent; the per-event emails and the statement cover the same information.

## Known limits

- Supabase's built-in email sender is heavily rate limited. For more than a few sign-ups an hour, configure custom SMTP in Supabase (Resend provides SMTP credentials).
- Resend's shared `onboarding@resend.dev` sender only delivers to the address that owns the Resend account until a domain is verified.
- Vercel's free plan runs cron once a day, so a transfer left pending by a provider outage is reconciled within a day (webhooks normally settle it in seconds).
