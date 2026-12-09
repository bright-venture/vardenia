import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * The website-only listing form (7 December 2026, lib/place-submission).
 *
 * - businesses.submission_plan: which public form sent a submission,
 *   'magazine' or 'website' (tier Bronze, paid in full in one payment).
 *   Existing rows stay empty: every form sent before this was a magazine one,
 *   and the code reads empty as magazine.
 * - settings.website_listing_price: the website listing's price for one
 *   year (Settings, Website listings tab). No default: while it is empty the
 *   website-only form is closed, so no price is ever written by the code.
 *
 * Additive: a new enum type and two nullable columns. `IF NOT EXISTS` makes
 * it safe on a dev database the schema push already changed.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'enum_businesses_submission_plan' AND n.nspname = 'payload') THEN
      CREATE TYPE "payload"."enum_businesses_submission_plan" AS ENUM('magazine', 'website');
    END IF;
  END $$;
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "submission_plan" "payload"."enum_businesses_submission_plan";
  ALTER TABLE "payload"."settings" ADD COLUMN IF NOT EXISTS "website_listing_price" numeric;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload"."settings" DROP COLUMN IF EXISTS "website_listing_price";
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "submission_plan";
  DROP TYPE IF EXISTS "payload"."enum_businesses_submission_plan";`)
}
