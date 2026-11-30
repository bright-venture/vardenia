import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * A QR code printed in more than one issue (30 November 2026). A listing in
 * All Lebanon is also printed in its regional edition with the same code, and
 * `qr_codes.issue_id` holds one issue. QR codes get a has-many relationship,
 * "Also printed in", stored the way Payload stores one: the table
 * `qr_codes_rels` (`path` = 'alsoPrintedIn', `issues_id`), with its two
 * foreign keys and four indexes, and row level security on like every table.
 *
 * Additive only: `qr_codes.issue_id` is untouched (the scan route reads it as
 * one column), nothing is copied or removed. Idempotent, because the
 * development database got it by hand the same day, with the owner's
 * agreement.
 *
 * `down` drops the table.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  CREATE TABLE IF NOT EXISTS "payload"."qr_codes_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"issues_id" integer
  );
  DO $$ BEGIN
    ALTER TABLE "payload"."qr_codes_rels" ADD CONSTRAINT "qr_codes_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "payload"."qr_codes"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END $$;
  DO $$ BEGIN
    ALTER TABLE "payload"."qr_codes_rels" ADD CONSTRAINT "qr_codes_rels_issues_fk" FOREIGN KEY ("issues_id") REFERENCES "payload"."issues"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END $$;
  CREATE INDEX IF NOT EXISTS "qr_codes_rels_order_idx" ON "payload"."qr_codes_rels" USING btree ("order");
  CREATE INDEX IF NOT EXISTS "qr_codes_rels_parent_idx" ON "payload"."qr_codes_rels" USING btree ("parent_id");
  CREATE INDEX IF NOT EXISTS "qr_codes_rels_path_idx" ON "payload"."qr_codes_rels" USING btree ("path");
  CREATE INDEX IF NOT EXISTS "qr_codes_rels_issues_id_idx" ON "payload"."qr_codes_rels" USING btree ("issues_id");
  ALTER TABLE "payload"."qr_codes_rels" ENABLE ROW LEVEL SECURITY;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DROP TABLE IF EXISTS "payload"."qr_codes_rels" CASCADE;`)
}
