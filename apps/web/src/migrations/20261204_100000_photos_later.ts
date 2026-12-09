import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * "I'll add photos later" (4 December 2026, lib/place-photo-later).
 *
 * - place_upload_sessions.purpose: 'form' (the form's QR session) or 'later'
 *   (the photo link emailed when the owner sent the form without a photo,
 *   14 days, no idle time-out). Existing rows are all form sessions and are
 *   set to 'form'.
 * - Two history steps: 'photo_link_sent' and 'photos_added'.
 *
 * Additive: a new enum type, one column with a default, an index, two enum
 * values. `IF NOT EXISTS` makes it safe on a dev database the schema push
 * already changed. An enum value cannot be dropped, so `down` removes only the
 * column and its type.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'enum_place_upload_sessions_purpose' AND n.nspname = 'payload') THEN
      CREATE TYPE "payload"."enum_place_upload_sessions_purpose" AS ENUM('form', 'later');
    END IF;
  END $$;
  ALTER TABLE "payload"."place_upload_sessions" ADD COLUMN IF NOT EXISTS "purpose" "payload"."enum_place_upload_sessions_purpose" DEFAULT 'form';
  CREATE INDEX IF NOT EXISTS "place_upload_sessions_purpose_idx" ON "payload"."place_upload_sessions" USING btree ("purpose");
  ALTER TYPE "payload"."enum_businesses_submission_history_step" ADD VALUE IF NOT EXISTS 'photo_link_sent';
  ALTER TYPE "payload"."enum_businesses_submission_history_step" ADD VALUE IF NOT EXISTS 'photos_added';`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DELETE FROM "payload"."place_upload_sessions" WHERE "purpose" = 'later';
  DROP INDEX IF EXISTS "payload"."place_upload_sessions_purpose_idx";
  ALTER TABLE "payload"."place_upload_sessions" DROP COLUMN IF EXISTS "purpose";
  DROP TYPE IF EXISTS "payload"."enum_place_upload_sessions_purpose";`)
}
