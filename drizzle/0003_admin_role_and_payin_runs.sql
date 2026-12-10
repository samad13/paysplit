CREATE TYPE "public"."admin_run_result" AS ENUM('split', 'no_split', 'failed');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('customer', 'admin');--> statement-breakpoint
CREATE TABLE "admin_payin_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admin_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	"provider_reference" text NOT NULL,
	"pay_in_id" uuid,
	"execution_id" uuid,
	"result" "admin_run_result" NOT NULL,
	"message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_payin_runs_provider_reference_unique" UNIQUE("provider_reference"),
	CONSTRAINT "admin_runs_amount_positive" CHECK ("admin_payin_runs"."amount_minor" > 0)
);
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "role" "user_role" DEFAULT 'customer' NOT NULL;--> statement-breakpoint
ALTER TABLE "admin_payin_runs" ADD CONSTRAINT "admin_payin_runs_admin_id_profiles_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_payin_runs" ADD CONSTRAINT "admin_payin_runs_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_payin_runs" ADD CONSTRAINT "admin_payin_runs_pay_in_id_pay_ins_id_fk" FOREIGN KEY ("pay_in_id") REFERENCES "public"."pay_ins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_payin_runs" ADD CONSTRAINT "admin_payin_runs_execution_id_split_executions_id_fk" FOREIGN KEY ("execution_id") REFERENCES "public"."split_executions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_runs_created_idx" ON "admin_payin_runs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "admin_runs_user_idx" ON "admin_payin_runs" USING btree ("user_id","created_at");--> statement-breakpoint
-- Same as every other table (see 0001_guards): no policies, so Supabase's public API cannot read it.
ALTER TABLE admin_payin_runs ENABLE ROW LEVEL SECURITY;
