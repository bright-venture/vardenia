import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Packages tied to table types (18 December 2026). Hand-written. Not applied
 * by this change.
 *
 * One column on "payload"."businesses_nightlife_packages" for the package
 * field tableTypes: the ids of the table types it is offered on, like `nights`
 * for event nights. Empty on every earlier package, which stays on every table
 * type. `IF NOT EXISTS`, so safe where the schema push ran first.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses_nightlife_packages" ADD COLUMN IF NOT EXISTS "table_types" jsonb;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses_nightlife_packages" DROP COLUMN IF EXISTS "table_types";`)
}
