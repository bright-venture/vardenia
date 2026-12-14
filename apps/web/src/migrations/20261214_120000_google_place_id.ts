import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * The Google place a listing was picked from (14 December 2026): one nullable
 * column, so every existing listing is unchanged. Additive and idempotent.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "google_place_id" varchar;
  CREATE INDEX IF NOT EXISTS "businesses_google_place_id_idx" ON "payload"."businesses" USING btree ("google_place_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DROP INDEX IF EXISTS "payload"."businesses_google_place_id_idx";
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "google_place_id";`)
}
