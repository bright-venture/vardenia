import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Many seating areas of one kind (10 December 2026). Hand-written. Not applied
 * by this change.
 *
 * Adds `bookings.area_id`, which area of the restaurant a booking holds when it
 * has several indoor or outdoor ones (core seatingAreasOf key). `area` keeps
 * the kind, so the capacity triggers and older bookings are untouched. Only an
 * addition; `IF NOT EXISTS` keeps it safe on a dev database the schema push
 * already changed.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "area_id" varchar;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "area_id";`)
}
