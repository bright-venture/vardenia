import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Drops the sales owner (22 December 2026). Hand-written.
 *
 * Nothing read or wrote it and no listing held one. Dropping the column takes
 * its index and its link to users with it. `down` puts all three back, empty.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "sales_owner_id";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "sales_owner_id" integer;
  DO $$ BEGIN
    ALTER TABLE "payload"."businesses" ADD CONSTRAINT "businesses_sales_owner_id_users_id_fk" FOREIGN KEY ("sales_owner_id") REFERENCES "payload"."users"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE INDEX IF NOT EXISTS "businesses_sales_owner_idx" ON "payload"."businesses" USING btree ("sales_owner_id");`)
}
