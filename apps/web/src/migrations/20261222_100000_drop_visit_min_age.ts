import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Drops the listing-wide minimum age (22 December 2026). Hand-written.
 *
 * `visit.minAge` was a tour and activity detail. No kind of place states it
 * any more: an activity gives a minimum age on each price-list line (migration
 * 20261216_100000 copied the old value onto its lines), and no listing holds a
 * value. Only this one column goes; the price-list lines and the nightlife
 * rules keep their own minimum age. `down` puts the empty column back.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "visit_min_age";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "visit_min_age" numeric;`)
}
