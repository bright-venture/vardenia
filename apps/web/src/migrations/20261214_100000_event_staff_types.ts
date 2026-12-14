import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * More Event Staff event types (14 December 2026): Gala, Private Party,
 * Private Birthday, Exhibition, Opening and VIP Event. 'private-dinner' keeps
 * its value and is shown as Home Lunch/Dinner (lib/staff-request-event-types).
 *
 * Additive only: six values added to the type. No row changes.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   SET LOCAL lock_timeout = '5s';
   ALTER TYPE "payload"."enum_staff_requests_event_type" ADD VALUE IF NOT EXISTS 'gala' AFTER 'wedding';
   ALTER TYPE "payload"."enum_staff_requests_event_type" ADD VALUE IF NOT EXISTS 'private-party' AFTER 'gala';
   ALTER TYPE "payload"."enum_staff_requests_event_type" ADD VALUE IF NOT EXISTS 'private-birthday' AFTER 'private-party';
   ALTER TYPE "payload"."enum_staff_requests_event_type" ADD VALUE IF NOT EXISTS 'exhibition' AFTER 'corporate';
   ALTER TYPE "payload"."enum_staff_requests_event_type" ADD VALUE IF NOT EXISTS 'opening' AFTER 'exhibition';
   ALTER TYPE "payload"."enum_staff_requests_event_type" ADD VALUE IF NOT EXISTS 'vip' AFTER 'opening';`)
}

/**
 * Postgres cannot drop a value from a type, so the type is rebuilt with the
 * four first values. A request saved with a new type becomes 'other' first.
 */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   SET LOCAL lock_timeout = '5s';
   ALTER TABLE "payload"."staff_requests" ALTER COLUMN "event_type" SET DATA TYPE text;
   UPDATE "payload"."staff_requests" SET "event_type" = 'other'
     WHERE "event_type" IN ('gala', 'private-party', 'private-birthday', 'exhibition', 'opening', 'vip');
   DROP TYPE "payload"."enum_staff_requests_event_type";
   CREATE TYPE "payload"."enum_staff_requests_event_type" AS ENUM('wedding', 'private-dinner', 'corporate', 'other');
   ALTER TABLE "payload"."staff_requests" ALTER COLUMN "event_type"
     SET DATA TYPE "payload"."enum_staff_requests_event_type" USING "event_type"::"payload"."enum_staff_requests_event_type";`)
}
