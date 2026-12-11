import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Payment receipts of the business form (collections/PlacePaymentReceipts):
 * the table staff upload a receipt to and email to the owner, and the
 * locked-documents column every collection gets. Private: row level security
 * on, like every other table, so Supabase's public API cannot read it.
 *
 * Safe to run on a database the dev schema push already changed (every step
 * checks first). The payment lines (the payments array of a business) are not touched: a
 * receipt points at its line by id.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  DO $$ BEGIN
    CREATE TYPE "payload"."enum_place_payment_receipts_entry_type" AS ENUM('downpayment', 'balance');
  EXCEPTION WHEN duplicate_object THEN NULL;
  END $$;
  CREATE TABLE IF NOT EXISTS "payload"."place_payment_receipts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"business_id" integer NOT NULL,
  	"entry_id" varchar NOT NULL,
  	"entry_type" "payload"."enum_place_payment_receipts_entry_type" NOT NULL,
  	"sent_at" timestamp(3) with time zone,
  	"sent_by_id" integer,
  	"voided" boolean DEFAULT false,
  	"voided_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"focal_x" numeric,
  	"focal_y" numeric
  );
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "place_payment_receipts_id" integer;
  DO $$ BEGIN
    ALTER TABLE "payload"."place_payment_receipts" ADD CONSTRAINT "place_payment_receipts_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "payload"."businesses"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END $$;
  DO $$ BEGIN
    ALTER TABLE "payload"."place_payment_receipts" ADD CONSTRAINT "place_payment_receipts_sent_by_id_users_id_fk" FOREIGN KEY ("sent_by_id") REFERENCES "payload"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END $$;
  DO $$ BEGIN
    ALTER TABLE "payload"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_place_payment_receipts_fk" FOREIGN KEY ("place_payment_receipts_id") REFERENCES "payload"."place_payment_receipts"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END $$;
  CREATE INDEX IF NOT EXISTS "place_payment_receipts_business_idx" ON "payload"."place_payment_receipts" USING btree ("business_id");
  CREATE INDEX IF NOT EXISTS "place_payment_receipts_entry_id_idx" ON "payload"."place_payment_receipts" USING btree ("entry_id");
  CREATE INDEX IF NOT EXISTS "place_payment_receipts_sent_by_idx" ON "payload"."place_payment_receipts" USING btree ("sent_by_id");
  CREATE INDEX IF NOT EXISTS "place_payment_receipts_updated_at_idx" ON "payload"."place_payment_receipts" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "place_payment_receipts_created_at_idx" ON "payload"."place_payment_receipts" USING btree ("created_at");
  CREATE UNIQUE INDEX IF NOT EXISTS "place_payment_receipts_filename_idx" ON "payload"."place_payment_receipts" USING btree ("filename");
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_place_payment_receipts_id_idx" ON "payload"."payload_locked_documents_rels" USING btree ("place_payment_receipts_id");
  ALTER TABLE "payload"."place_payment_receipts" ENABLE ROW LEVEL SECURITY;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload"."place_payment_receipts" DISABLE ROW LEVEL SECURITY;
  DROP TABLE IF EXISTS "payload"."place_payment_receipts" CASCADE;
  DROP INDEX IF EXISTS "payload"."payload_locked_documents_rels_place_payment_receipts_id_idx";
  ALTER TABLE "payload"."payload_locked_documents_rels" DROP COLUMN IF EXISTS "place_payment_receipts_id";
  DROP TYPE IF EXISTS "payload"."enum_place_payment_receipts_entry_type";`)
}
