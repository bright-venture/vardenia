import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Weddings (14 December 2026): a wedding planner is requested like Event
 * Staff, in the same table. Adds the 'wedding-planner' role and three nullable
 * columns for the couple's names and the budget. Additive only: no row changes.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   SET LOCAL lock_timeout = '5s';
   ALTER TYPE "payload"."enum_staff_requests_role" ADD VALUE IF NOT EXISTS 'wedding-planner' AFTER 'waiters';
   ALTER TABLE "payload"."staff_requests" ADD COLUMN IF NOT EXISTS "bride_name" varchar;
   ALTER TABLE "payload"."staff_requests" ADD COLUMN IF NOT EXISTS "groom_name" varchar;
   ALTER TABLE "payload"."staff_requests" ADD COLUMN IF NOT EXISTS "budget" varchar;`)
}

/**
 * Postgres cannot drop a value from a type, so the role type is rebuilt with
 * its two first values. Wedding requests are removed first: without the role
 * they would be read as hostesses.
 */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   SET LOCAL lock_timeout = '5s';
   DELETE FROM "payload"."staff_requests" WHERE "role"::text = 'wedding-planner';
   ALTER TABLE "payload"."staff_requests" ALTER COLUMN "role" SET DATA TYPE text;
   DROP TYPE "payload"."enum_staff_requests_role";
   CREATE TYPE "payload"."enum_staff_requests_role" AS ENUM('hostesses', 'waiters');
   ALTER TABLE "payload"."staff_requests" ALTER COLUMN "role" SET DATA TYPE "payload"."enum_staff_requests_role" USING "role"::"payload"."enum_staff_requests_role";
   ALTER TABLE "payload"."staff_requests" DROP COLUMN IF EXISTS "bride_name";
   ALTER TABLE "payload"."staff_requests" DROP COLUMN IF EXISTS "groom_name";
   ALTER TABLE "payload"."staff_requests" DROP COLUMN IF EXISTS "budget";`)
}
