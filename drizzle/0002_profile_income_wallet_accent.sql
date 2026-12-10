ALTER TABLE "profiles" ADD COLUMN "employer" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "expected_salary_minor" bigint;--> statement-breakpoint
ALTER TABLE "wallets" ADD COLUMN "accent_color" text DEFAULT 'blue' NOT NULL;