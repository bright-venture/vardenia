import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Whether a nightlife venue has a smoking section (22 December 2026).
 * Hand-written.
 *
 * `businesses.nightlife_smoking_section`: off for every listing until its
 * owner or the team ticks it. Bookings that already asked for smoking keep it.
 * Additive and idempotent; `down` drops the column.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "nightlife_smoking_section" boolean DEFAULT false;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "nightlife_smoking_section";`)
}
