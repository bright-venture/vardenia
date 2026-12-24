import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * A brand's kind (22 December 2026). Hand-written.
 *
 * The kind of place a brand holds (Stay, Eat & Drink, ...) is its listings'
 * category, kept in step by hooks/syncBrandKind so the Brands list can show it
 * and filter by it. Up adds the column, then fills it for the brands that
 * exist from any one of their listings (the trash included: a brand with only
 * trashed listings still has a kind). A brand with no listing stays empty.
 * Down drops the column and its type.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DO $$ BEGIN
    CREATE TYPE "payload"."enum_brands_kind" AS ENUM('hospitality', 'food-and-beverage', 'tourism', 'weddings', 'lifestyle', 'transportation', 'services', 'other');
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  ALTER TABLE "payload"."brands" ADD COLUMN IF NOT EXISTS "kind" "payload"."enum_brands_kind";
  CREATE INDEX IF NOT EXISTS "brands_kind_idx" ON "payload"."brands" USING btree ("kind");
  UPDATE "payload"."brands" b
     SET "kind" = (
       SELECT x."category"::text::"payload"."enum_brands_kind"
         FROM "payload"."businesses" x
        WHERE x."brand_id" = b."id" AND x."category" IS NOT NULL
        ORDER BY x."id"
        LIMIT 1
     )
   WHERE b."kind" IS NULL;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DROP INDEX IF EXISTS "payload"."brands_kind_idx";
  ALTER TABLE "payload"."brands" DROP COLUMN IF EXISTS "kind";
  DROP TYPE IF EXISTS "payload"."enum_brands_kind";`)
}
