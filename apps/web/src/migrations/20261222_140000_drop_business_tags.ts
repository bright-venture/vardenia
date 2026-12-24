import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Drops the editorial tags (22 December 2026). Hand-written.
 *
 * Nothing read them and no listing held one. A list of text values has no
 * table of its own: Payload keeps it in the shared "businesses_texts" table,
 * told apart by its path. So no table or column goes, only any leftover tag
 * rows (the shared dev and staging database has none; a bulk import may have
 * left some elsewhere). There is nothing to put back.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DELETE FROM "payload"."businesses_texts" WHERE "path" = 'tags';`)
}

export async function down(_: MigrateDownArgs): Promise<void> {
  // The tags were never read and cannot be rebuilt from anything.
}
