import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Why a nightlife package's bill is not the price it was booked at
 * (22 December 2026). Hand-written.
 *
 * Two columns on "payload"."bookings": billChangeReason (one of five) and
 * billChangeNote (the venue's words, for "other"). Empty on every existing
 * booking. Additive and idempotent; `down` drops both and the type.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DO $$ BEGIN
    CREATE TYPE "payload"."enum_bookings_bill_change_reason" AS ENUM('no-package', 'guest-count', 'package-changed', 'ordered-more', 'other');
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "bill_change_reason" "payload"."enum_bookings_bill_change_reason";
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "bill_change_note" varchar;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "bill_change_reason";
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "bill_change_note";
  DROP TYPE IF EXISTS "payload"."enum_bookings_bill_change_reason";`)
}
