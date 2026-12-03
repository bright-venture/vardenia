import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * The company Whish number is gone from Site Settings (2 December 2026): Whish
 * is paid in its own Vardenia app, so no email shows a number to pay to.
 *
 * `IF EXISTS` makes it safe on a dev database the schema push already
 * changed. `down` puts the column back with its old default.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload"."settings" DROP COLUMN IF EXISTS "magazine_places_whish_number";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload"."settings" ADD COLUMN IF NOT EXISTS "magazine_places_whish_number" varchar DEFAULT '+96179300350';`)
}
