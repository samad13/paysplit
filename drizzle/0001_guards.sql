-- Guards that live in the database, so they hold even if application code is wrong.

-- 1. The ledger is append-only.
CREATE FUNCTION ledger_entries_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries is append-only: % is not allowed', TG_OP;
END $$;
--> statement-breakpoint
CREATE TRIGGER ledger_entries_no_change
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION ledger_entries_immutable();
--> statement-breakpoint

-- 2. Every journal must balance (debits = credits) by the time its transaction commits.
CREATE FUNCTION ledger_journal_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  difference bigint;
BEGIN
  SELECT COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount_minor ELSE -amount_minor END), 0)
    INTO difference
    FROM ledger_entries
   WHERE journal_id = NEW.journal_id;
  IF difference <> 0 THEN
    RAISE EXCEPTION 'journal % is not balanced (off by %)', NEW.journal_id, difference;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER ledger_journal_must_balance
  AFTER INSERT ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ledger_journal_balanced();
--> statement-breakpoint

-- 3. Row level security with no policies: Supabase's public API (anon and
--    authenticated keys) can read and write nothing. All access goes through
--    the application server, which authorises every query by user id.
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE kyc_verifications ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE collection_accounts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE wallets ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE beneficiaries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE split_rules ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE pay_ins ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE split_executions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE split_execution_items ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ledger_accounts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE ledger_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE webhook_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;
