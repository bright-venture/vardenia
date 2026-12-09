import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Visit confirmation (8 December 2026, plan Task 2). Hand-written. Not applied
 * by this change.
 *
 * Three columns on "payload"."bookings", for the Bookings fields
 * visitConfirmedAt, visitConfirmedBy and problemReportedAt: when the visit was
 * confirmed (the guest's scan or the 24 hour auto-complete), which of the two
 * it was (its own enum, named after its table as Payload names it), and when
 * the guest reported a problem. Bookings are not versioned, so `_bookings_v`
 * does not exist and is not touched.
 *
 * `IF NOT EXISTS` everywhere, so it is safe on a dev database the schema push
 * already changed. `down` drops the columns, then the type.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'enum_bookings_visit_confirmed_by' AND n.nspname = 'payload') THEN
      CREATE TYPE "payload"."enum_bookings_visit_confirmed_by" AS ENUM('scan', 'auto');
    END IF;
  END $$;
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "visit_confirmed_at" timestamp(3) with time zone;
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "visit_confirmed_by" "payload"."enum_bookings_visit_confirmed_by";
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "problem_reported_at" timestamp(3) with time zone;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "visit_confirmed_at";
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "visit_confirmed_by";
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "problem_reported_at";
  DROP TYPE IF EXISTS "payload"."enum_bookings_visit_confirmed_by";`)
}
