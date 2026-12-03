import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * A new history step, 'places_changed' (2 December 2026): staff changed the
 * magazine places of a form (moved, added, replaced or removed some) before it
 * was published.
 *
 * `IF NOT EXISTS` makes it safe on a dev database the schema push already
 * changed. An enum value cannot be dropped, so `down` leaves it: no row needs
 * it to be gone, and rows that use it stay readable.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TYPE "payload"."enum_businesses_submission_history_step" ADD VALUE IF NOT EXISTS 'places_changed';`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`SELECT 1;`)
}
