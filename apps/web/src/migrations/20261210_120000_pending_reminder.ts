import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * A reminder for a hotel request nobody has answered (10 December 2026).
 * Hand-written. Not applied by this change.
 *
 * Adds `bookings.owner_reminded_at`, set when the venue is reminded 24 hours
 * after a hotel or guest-house request (lib/stay-requests), so the reminder
 * goes once. Only an addition; `IF NOT EXISTS` keeps it safe on a dev database
 * the schema push already changed.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "owner_reminded_at" timestamp(3) with time zone;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "owner_reminded_at";`)
}
