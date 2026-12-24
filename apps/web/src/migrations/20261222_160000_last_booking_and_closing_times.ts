import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Last booking before closing, and the kitchen's and the bar's closing times
 * (22 December 2026). Hand-written.
 *
 * - `businesses.booking_last_booking_minutes`: how long before closing the
 *   last table may be booked, one of four choices. Existing listings start at
 *   an hour. Bookings already made are not touched.
 * - `businesses.visit_kitchen_closes_at`, `visit_bar_closes_at`: a 24-hour
 *   "HH:MM" shown to guests, empty until the owner or the team fills it.
 *
 * Additive and idempotent. `down` drops the three columns and the enum.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DO $$ BEGIN
    CREATE TYPE "payload"."enum_businesses_booking_last_booking_minutes" AS ENUM('30', '60', '90', '120');
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "booking_last_booking_minutes" "payload"."enum_businesses_booking_last_booking_minutes" DEFAULT '60';
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "visit_kitchen_closes_at" varchar;
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "visit_bar_closes_at" varchar;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "visit_bar_closes_at";
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "visit_kitchen_closes_at";
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "booking_last_booking_minutes";
  DROP TYPE IF EXISTS "payload"."enum_businesses_booking_last_booking_minutes";`)
}
