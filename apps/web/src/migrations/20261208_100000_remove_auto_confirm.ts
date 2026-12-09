import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * No booking confirms itself (8 December 2026): the `booking.autoConfirm`
 * setting is gone from every service, so its two columns go too. Hand-written.
 * Not applied by this change.
 *
 * Every booking is a request the venue answers; the setting never decided
 * anything any more (guardBookingWrite always writes `pending`). `IF EXISTS`,
 * so it is safe on a dev database the schema push already changed.
 *
 * `down` puts the columns back, off for every row (the value of a column that
 * nothing read is not worth restoring).
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "booking_auto_confirm";
  ALTER TABLE "payload"."_businesses_v" DROP COLUMN IF EXISTS "version_booking_auto_confirm";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "booking_auto_confirm" boolean DEFAULT false;
  ALTER TABLE "payload"."_businesses_v" ADD COLUMN IF NOT EXISTS "version_booking_auto_confirm" boolean DEFAULT false;`)
}
