import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Drops the free-text cancellation policy (22 December 2026). Hand-written.
 *
 * No listing had one, only staff could write it, and the cancellation notice
 * in hours is the rule that is enforced and shown. The field was localised, so
 * its column is in the locales table. `down` puts the empty column back.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses_locales" DROP COLUMN IF EXISTS "booking_cancellation_policy";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses_locales" ADD COLUMN IF NOT EXISTS "booking_cancellation_policy" varchar;`)
}
