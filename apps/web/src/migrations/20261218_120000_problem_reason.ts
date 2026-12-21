import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Why a guest reported a problem (18 December 2026). Hand-written. Not applied
 * by this change.
 *
 * Two columns on "payload"."bookings", for the Bookings fields problemReason
 * ("did not come" or "the amount differs") and problemAmount (what the guest
 * says they paid, for the second). Empty on every earlier report: those are
 * billed as before. `IF NOT EXISTS`, so safe where the schema push ran first.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'enum_bookings_problem_reason' AND n.nspname = 'payload') THEN
      CREATE TYPE "payload"."enum_bookings_problem_reason" AS ENUM('did-not-come', 'amount-differs');
    END IF;
  END $$;
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "problem_reason" "payload"."enum_bookings_problem_reason";
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "problem_amount" numeric;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "problem_reason";
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "problem_amount";
  DROP TYPE IF EXISTS "payload"."enum_bookings_problem_reason";`)
}
