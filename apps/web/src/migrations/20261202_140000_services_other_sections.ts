import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Two new sections, Services and Other (2 December 2026), listed and never
 * booked, each with one kind of the same name (packages/core taxonomy).
 *
 * Adds the values to the six enums that list sections, kinds or section pages:
 * a listing's category and kinds, an article's category (and its saved
 * versions), a QR code's category, and Site settings' Hidden pages. Additions
 * only: no row changes. `IF NOT EXISTS` makes it safe to run again, and on a
 * dev database the schema push already added them.
 *
 * Postgres cannot drop a value from an enum, so `down` does nothing: an unused
 * value is harmless, and removing the sections from the code is enough.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TYPE "payload"."enum_businesses_category" ADD VALUE IF NOT EXISTS 'services';
  ALTER TYPE "payload"."enum_businesses_category" ADD VALUE IF NOT EXISTS 'other';
  ALTER TYPE "payload"."enum_businesses_subcategories" ADD VALUE IF NOT EXISTS 'services';
  ALTER TYPE "payload"."enum_businesses_subcategories" ADD VALUE IF NOT EXISTS 'other';
  ALTER TYPE "payload"."enum_articles_category" ADD VALUE IF NOT EXISTS 'services';
  ALTER TYPE "payload"."enum_articles_category" ADD VALUE IF NOT EXISTS 'other';
  ALTER TYPE "payload"."enum__articles_v_version_category" ADD VALUE IF NOT EXISTS 'services';
  ALTER TYPE "payload"."enum__articles_v_version_category" ADD VALUE IF NOT EXISTS 'other';
  ALTER TYPE "payload"."enum_qr_codes_category" ADD VALUE IF NOT EXISTS 'services';
  ALTER TYPE "payload"."enum_qr_codes_category" ADD VALUE IF NOT EXISTS 'other';
  ALTER TYPE "payload"."enum_settings_hidden_pages" ADD VALUE IF NOT EXISTS 'services';
  ALTER TYPE "payload"."enum_settings_hidden_pages" ADD VALUE IF NOT EXISTS 'other';`)
}

export async function down(_args: MigrateDownArgs): Promise<void> {
  // Enum values cannot be dropped in Postgres; see the note above.
}
