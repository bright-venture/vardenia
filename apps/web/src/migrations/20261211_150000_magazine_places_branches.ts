import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Magazine places as branches (11 December 2026): each place a form reserved
 * after the first says which listing prints it. `new_branch`: another branch
 * of the business's brand, made with its own listing and QR code on the first
 * publish (hooks/splitFormBranches). `same_place_as`: the position of an
 * earlier place of the same form. `address`: the new branch's address.
 *
 * Additive only: three nullable columns (new_branch defaults to false), so
 * every existing place keeps printing its business, as before.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."magazine_places" ADD COLUMN IF NOT EXISTS "new_branch" boolean DEFAULT false;
  ALTER TABLE "payload"."magazine_places" ADD COLUMN IF NOT EXISTS "same_place_as" numeric;
  ALTER TABLE "payload"."magazine_places" ADD COLUMN IF NOT EXISTS "address" varchar;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."magazine_places" DROP COLUMN IF EXISTS "address";
  ALTER TABLE "payload"."magazine_places" DROP COLUMN IF EXISTS "same_place_as";
  ALTER TABLE "payload"."magazine_places" DROP COLUMN IF EXISTS "new_branch";`)
}
