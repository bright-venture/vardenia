import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * How a business pays Vardenia for its magazine place (28 November 2026): the
 * Magazine Places form asks "How will you pay Vardenia?" (Whish, or cash at
 * the office) instead of what the venue's guests can pay with. Adds:
 *  - the enum `enum_businesses_submission_payment_method` ('whish', 'cash');
 *  - `businesses.submission_payment_method`, nullable, no default.
 *
 * Data: none. Existing listings keep an empty value (the emails read empty as
 * Whish, as before). On the development database it was added by hand the
 * same day, with the owner's agreement.
 *
 * `down` drops the column, then the type.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  -- The ALTER takes a heavy lock while old code still serves traffic.
  SET LOCAL lock_timeout = '5s';
  DO $$ BEGIN
    CREATE TYPE "payload"."enum_businesses_submission_payment_method" AS ENUM('whish', 'cash');
  EXCEPTION WHEN duplicate_object THEN NULL;
  END $$;
  ALTER TABLE "payload"."businesses"
    ADD COLUMN IF NOT EXISTS "submission_payment_method" "payload"."enum_businesses_submission_payment_method";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "submission_payment_method";
  DROP TYPE IF EXISTS "payload"."enum_businesses_submission_payment_method";`)
}
