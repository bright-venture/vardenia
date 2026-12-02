import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Magazine places: remember who writes the description (1 December 2026).
 *
 * The form's "Have Vardenia write my listing description" box is now saved on
 * each place (`magazine_places.write_description`), so staff can see and
 * filter the places whose text they still have to write. Before, it was only
 * a line in the submission history.
 *
 * Additive and idempotent: one column with a default, no row is rewritten
 * beyond the default. No .json snapshot, like the index migration before it.
 * `down` drops the column.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."magazine_places" ADD COLUMN IF NOT EXISTS "write_description" boolean DEFAULT false;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload"."magazine_places" DROP COLUMN IF EXISTS "write_description";`)
}
