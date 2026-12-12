import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/** Integer minor units (kobo). Safe as a JS number up to ~₦90 trillion. */
const money = (name: string) => bigint(name, { mode: "number" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const ts = (name: string) => timestamp(name, { withTimezone: true });
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

export const kycStatus = pgEnum("kyc_status", [
  "not_started",
  "in_progress",
  "pending_review",
  "action_required",
  "approved",
  "rejected",
]);
export const accountStatus = pgEnum("collection_account_status", ["pending", "active", "failed"]);
export const destinationType = pgEnum("destination_type", ["wallet", "beneficiary"]);
export const allocationMethod = pgEnum("allocation_method", ["fixed", "percentage"]);
export const ruleStatus = pgEnum("rule_status", ["draft", "active", "paused"]);
export const executionTrigger = pgEnum("execution_trigger", ["auto", "manual"]);
export const executionStatus = pgEnum("execution_status", [
  "pending",
  "successful",
  "partially_completed",
  "failed",
]);
export const itemOutcome = pgEnum("item_outcome", ["allocated", "skipped"]);
export const transactionType = pgEnum("transaction_type", [
  "salary_in",
  "wallet_allocation",
  "beneficiary_transfer",
  "wallet_to_salary",
]);
export const transactionStatus = pgEnum("transaction_status", [
  "pending",
  "retrying",
  "success",
  "failed",
  "reversed",
]);
export const ledgerAccountKind = pgEnum("ledger_account_kind", [
  "salary", // user's collection (salary) balance
  "wallet", // one per savings wallet
  "transfer_clearing", // user funds held for payouts that are in flight
  "provider_float", // system: cash held at the payment provider
]);
export const entryDirection = pgEnum("entry_direction", ["debit", "credit"]);
/** Admins are only ever made by `npm run admin:create`, never by sign-up. */
export const userRole = pgEnum("user_role", ["customer", "admin"]);
export const adminRunResult = pgEnum("admin_run_result", ["split", "no_split", "failed"]);

export const profiles = pgTable("profiles", {
  /** Same id as the Supabase auth user. */
  id: uuid("id").primaryKey(),
  email: text("email").notNull(),
  firstName: text("first_name").notNull().default(""),
  lastName: text("last_name").notNull().default(""),
  country: text("country"),
  phone: text("phone"),
  salaryDay: integer("salary_day"),
  /** Self-declared, for planning and previews only. Splits always use the real pay-in. */
  employer: text("employer"),
  expectedSalaryMinor: money("expected_salary_minor"),
  kycStatus: kycStatus("kyc_status").notNull().default("not_started"),
  notifyEmail: boolean("notify_email").notNull().default(true),
  role: userRole("role").notNull().default("customer"),
  /** When the profile photo last changed (null: no photo). Also versions the photo URL. */
  photoUpdatedAt: ts("photo_updated_at"),
  createdAt: createdAt(),
});

/** The profile photo, already resized and stripped of metadata (see server/photos.ts). */
export const profilePhotos = pgTable("profile_photos", {
  userId: uuid("user_id").primaryKey().references(() => profiles.id),
  contentType: text("content_type").notNull(),
  data: bytea("data").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const kycVerifications = pgTable(
  "kyc_verifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => profiles.id),
    provider: text("provider").notNull(),
    idType: text("id_type").notNull(),
    /** Only the last four digits are ever stored. */
    idLast4: text("id_last4").notNull(),
    status: kycStatus("status").notNull(),
    livenessPassed: boolean("liveness_passed"),
    selfieMatched: boolean("selfie_matched"),
    message: text("message"),
    createdAt: createdAt(),
  },
  (t) => [index("kyc_user_idx").on(t.userId, t.createdAt)],
);

export const collectionAccounts = pgTable("collection_accounts", {
  userId: uuid("user_id").primaryKey().references(() => profiles.id),
  provider: text("provider").notNull(),
  status: accountStatus("status").notNull().default("pending"),
  customerCode: text("customer_code").unique(),
  accountNumber: text("account_number").unique(),
  accountName: text("account_name"),
  bankName: text("bank_name"),
  failureReason: text("failure_reason"),
  createdAt: createdAt(),
});

export const wallets = pgTable(
  "wallets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => profiles.id),
    name: text("name").notNull(),
    category: text("category").notNull(),
    targetMinor: money("target_minor"),
    description: text("description"),
    /** Card colour on the dashboard and destinations pages. */
    accentColor: text("accent_color").notNull().default("blue"),
    archivedAt: ts("archived_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("wallets_user_idx").on(t.userId),
    check("wallets_target_positive", sql`${t.targetMinor} is null or ${t.targetMinor} > 0`),
  ],
);

export const beneficiaries = pgTable(
  "beneficiaries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => profiles.id),
    name: text("name").notNull(),
    category: text("category").notNull(),
    bankCode: text("bank_code").notNull(),
    bankName: text("bank_name").notNull(),
    accountNumber: text("account_number").notNull(),
    accountName: text("account_name").notNull(),
    narration: text("narration"),
    /** Provider-side recipient, created lazily on first payout. */
    recipientCode: text("recipient_code"),
    archivedAt: ts("archived_at"),
    createdAt: createdAt(),
  },
  (t) => [index("beneficiaries_user_idx").on(t.userId)],
);

export const splitRules = pgTable(
  "split_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => profiles.id),
    name: text("name").notNull(),
    destinationType: destinationType("destination_type").notNull(),
    walletId: uuid("wallet_id").references(() => wallets.id),
    beneficiaryId: uuid("beneficiary_id").references(() => beneficiaries.id),
    method: allocationMethod("method").notNull(),
    /** Kobo for fixed rules, basis points for percentage rules. */
    value: money("value").notNull(),
    priority: integer("priority").notNull(),
    status: ruleStatus("status").notNull().default("draft"),
    deletedAt: ts("deleted_at"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("rules_user_idx").on(t.userId),
    // One live rule per destination.
    uniqueIndex("rules_one_per_wallet").on(t.walletId).where(sql`${t.deletedAt} is null`),
    uniqueIndex("rules_one_per_beneficiary").on(t.beneficiaryId).where(sql`${t.deletedAt} is null`),
    check(
      "rules_one_destination",
      sql`(${t.destinationType} = 'wallet' and ${t.walletId} is not null and ${t.beneficiaryId} is null)
       or (${t.destinationType} = 'beneficiary' and ${t.beneficiaryId} is not null and ${t.walletId} is null)`,
    ),
    check("rules_priority_range", sql`${t.priority} between 1 and 10`),
    check(
      "rules_value_range",
      sql`${t.value} > 0 and (${t.method} = 'fixed' or ${t.value} <= 10000)`,
    ),
  ],
);

export const payIns = pgTable(
  "pay_ins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => profiles.id),
    provider: text("provider").notNull(),
    /** The provider's reference for the credit: the idempotency key for a salary payment. */
    providerReference: text("provider_reference").notNull(),
    amountMinor: money("amount_minor").notNull(),
    currency: text("currency").notNull(),
    senderName: text("sender_name"),
    receivedAt: ts("received_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("pay_ins_provider_ref").on(t.provider, t.providerReference),
    index("pay_ins_user_idx").on(t.userId, t.receivedAt),
    check("pay_ins_amount_positive", sql`${t.amountMinor} > 0`),
  ],
);

export const splitExecutions = pgTable(
  "split_executions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reference: text("reference").notNull().unique(),
    userId: uuid("user_id").notNull().references(() => profiles.id),
    /** UNIQUE: a salary payment can be split exactly once. */
    payInId: uuid("pay_in_id").notNull().unique().references(() => payIns.id),
    trigger: executionTrigger("trigger").notNull(),
    status: executionStatus("status").notNull().default("pending"),
    salaryMinor: money("salary_minor").notNull(),
    availableMinor: money("available_minor").notNull(),
    createdAt: createdAt(),
    completedAt: ts("completed_at"),
  },
  (t) => [index("executions_user_idx").on(t.userId, t.createdAt)],
);

export const splitExecutionItems = pgTable(
  "split_execution_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    executionId: uuid("execution_id").notNull().references(() => splitExecutions.id),
    ruleId: uuid("rule_id").notNull().references(() => splitRules.id),
    // Snapshot of the rule as it was when it ran, so history survives edits.
    ruleName: text("rule_name").notNull(),
    destinationType: destinationType("destination_type").notNull(),
    destinationName: text("destination_name").notNull(),
    method: allocationMethod("method").notNull(),
    value: money("value").notNull(),
    priority: integer("priority").notNull(),
    requestedMinor: money("requested_minor").notNull(),
    allocatedMinor: money("allocated_minor").notNull(),
    availableBeforeMinor: money("available_before_minor").notNull(),
    outcome: itemOutcome("outcome").notNull(),
    skipReason: text("skip_reason"),
    transactionId: uuid("transaction_id"),
  },
  (t) => [index("items_execution_idx").on(t.executionId)],
);

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => profiles.id),
    reference: text("reference").notNull().unique(),
    /** Client-supplied key for user-initiated movements (double-submit protection). */
    idempotencyKey: text("idempotency_key").unique(),
    type: transactionType("type").notNull(),
    status: transactionStatus("status").notNull(),
    amountMinor: money("amount_minor").notNull(),
    currency: text("currency").notNull(),
    description: text("description").notNull(),
    sourceLabel: text("source_label").notNull(),
    destinationLabel: text("destination_label").notNull(),
    walletId: uuid("wallet_id").references(() => wallets.id),
    beneficiaryId: uuid("beneficiary_id").references(() => beneficiaries.id),
    executionId: uuid("execution_id").references(() => splitExecutions.id),
    /** Payout attempt number; each attempt has its own provider reference. */
    attempt: integer("attempt").notNull().default(1),
    providerReference: text("provider_reference").unique(),
    dispatchedAt: ts("dispatched_at"),
    failureReason: text("failure_reason"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    settledAt: ts("settled_at"),
  },
  (t) => [
    index("transactions_user_idx").on(t.userId, t.createdAt),
    index("transactions_open_idx").on(t.status).where(sql`${t.status} in ('pending','retrying')`),
    check("transactions_amount_positive", sql`${t.amountMinor} > 0`),
  ],
);

export const ledgerAccounts = pgTable(
  "ledger_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: ledgerAccountKind("kind").notNull(),
    userId: uuid("user_id").references(() => profiles.id),
    walletId: uuid("wallet_id").references(() => wallets.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("ledger_salary_per_user").on(t.userId).where(sql`${t.kind} = 'salary'`),
    uniqueIndex("ledger_clearing_per_user").on(t.userId).where(sql`${t.kind} = 'transfer_clearing'`),
    uniqueIndex("ledger_account_per_wallet").on(t.walletId).where(sql`${t.kind} = 'wallet'`),
    uniqueIndex("ledger_single_float").on(t.kind).where(sql`${t.kind} = 'provider_float'`),
  ],
);

/** Append-only. A database trigger rejects UPDATE and DELETE (see migrations). */
export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    /** All entries of one balanced movement share a journal id. */
    journalId: uuid("journal_id").notNull(),
    transactionId: uuid("transaction_id").notNull().references(() => transactions.id),
    accountId: uuid("account_id").notNull().references(() => ledgerAccounts.id),
    direction: entryDirection("direction").notNull(),
    amountMinor: money("amount_minor").notNull(),
    memo: text("memo").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("entries_account_idx").on(t.accountId),
    index("entries_transaction_idx").on(t.transactionId),
    index("entries_journal_idx").on(t.journalId),
    check("entries_amount_positive", sql`${t.amountMinor} > 0`),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => profiles.id),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    link: text("link"),
    /** One notification per real-world event, however often it is reported. */
    dedupeKey: text("dedupe_key").notNull().unique(),
    readAt: ts("read_at"),
    createdAt: createdAt(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("user_id"),
    action: text("action").notNull(),
    entityId: text("entity_id"),
    metadata: jsonb("metadata"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_user_idx").on(t.userId, t.createdAt)],
);

/** One row per admin test pay-in: who ran it, for whom, and what happened. */
export const adminPayInRuns = pgTable(
  "admin_payin_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adminId: uuid("admin_id").notNull().references(() => profiles.id),
    userId: uuid("user_id").notNull().references(() => profiles.id),
    amountMinor: money("amount_minor").notNull(),
    /** The reference on the signed provider event, i.e. pay_ins.provider_reference. */
    providerReference: text("provider_reference").notNull().unique(),
    payInId: uuid("pay_in_id").references(() => payIns.id),
    executionId: uuid("execution_id").references(() => splitExecutions.id),
    result: adminRunResult("result").notNull(),
    /** Why no split ran, or what went wrong. Safe to display. */
    message: text("message"),
    createdAt: createdAt(),
  },
  (t) => [index("admin_runs_created_idx").on(t.createdAt), index("admin_runs_user_idx").on(t.userId, t.createdAt), check("admin_runs_amount_positive", sql`${t.amountMinor} > 0`)],
);

export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    provider: text("provider").notNull(),
    eventKey: text("event_key").notNull(),
    eventType: text("event_type").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("webhook_event_key").on(t.provider, t.eventKey)],
);

export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: ts("window_start").notNull(),
    count: integer("count").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

export type Profile = typeof profiles.$inferSelect;
export type Wallet = typeof wallets.$inferSelect;
export type Beneficiary = typeof beneficiaries.$inferSelect;
export type SplitRule = typeof splitRules.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type SplitExecution = typeof splitExecutions.$inferSelect;
export type AdminPayInRun = typeof adminPayInRuns.$inferSelect;
export type KycStatus = (typeof kycStatus.enumValues)[number];
export type TransactionStatus = (typeof transactionStatus.enumValues)[number];
export type TransactionType = (typeof transactionType.enumValues)[number];
export type ExecutionStatus = (typeof executionStatus.enumValues)[number];
