import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Event Staff: the guest may cancel a request (10 December 2026,
 * docs/EVENT-STAFF-PRD.md D2). Hand-written. Not applied by this change.
 *
 * Adds `cancelled` to the request statuses. Like 20260826_092448_home_qr_target,
 * `ADD VALUE` runs inside Payload's transaction, which Supabase's Postgres
 * allows as long as nothing here uses the new value; `IF NOT EXISTS` keeps it
 * safe on a dev database the schema push already changed.
 *
 * `down` rebuilds the type without the value and fails, on purpose, if any
 * request is already cancelled: set those back by hand first.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "payload"."enum_staff_requests_status" ADD VALUE IF NOT EXISTS 'cancelled';`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload"."staff_requests" ALTER COLUMN "status" SET DATA TYPE text;
  ALTER TABLE "payload"."staff_requests" ALTER COLUMN "status" SET DEFAULT 'new'::text;
  DROP TYPE "payload"."enum_staff_requests_status";
  CREATE TYPE "payload"."enum_staff_requests_status" AS ENUM('new', 'contacted', 'confirmed', 'declined');
  ALTER TABLE "payload"."staff_requests" ALTER COLUMN "status" SET DEFAULT 'new'::"payload"."enum_staff_requests_status";
  ALTER TABLE "payload"."staff_requests" ALTER COLUMN "status" SET DATA TYPE "payload"."enum_staff_requests_status" USING "status"::"payload"."enum_staff_requests_status";`)
}
