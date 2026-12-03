import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * The Magazine Places form makes its listing only at Submit (2 December 2026).
 *
 * The photo session is opened at step 3, before any listing exists, so its
 * `business_id` may be empty until Submit links it. The logo and the main
 * photo wait on the session meanwhile (`logo_id`, `hero_id`, media; a deleted
 * media row empties them) and move onto the listing when it is created.
 *
 * Additive: one column loses NOT NULL, two empty columns are added. No row
 * changes. `IF NOT EXISTS` makes it safe on a dev database the schema push
 * already updated.
 *
 * `down` removes the two columns and puts NOT NULL back, after deleting the
 * sessions that have no listing (photo-only sessions of unsent forms).
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."place_upload_sessions" ALTER COLUMN "business_id" DROP NOT NULL;
  ALTER TABLE "payload"."place_upload_sessions" ADD COLUMN IF NOT EXISTS "logo_id" integer;
  ALTER TABLE "payload"."place_upload_sessions" ADD COLUMN IF NOT EXISTS "hero_id" integer;
  DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'place_upload_sessions_logo_id_media_id_fk') THEN
      ALTER TABLE "payload"."place_upload_sessions" ADD CONSTRAINT "place_upload_sessions_logo_id_media_id_fk" FOREIGN KEY ("logo_id") REFERENCES "payload"."media"("id") ON DELETE set null ON UPDATE no action;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'place_upload_sessions_hero_id_media_id_fk') THEN
      ALTER TABLE "payload"."place_upload_sessions" ADD CONSTRAINT "place_upload_sessions_hero_id_media_id_fk" FOREIGN KEY ("hero_id") REFERENCES "payload"."media"("id") ON DELETE set null ON UPDATE no action;
    END IF;
  END $$;
  CREATE INDEX IF NOT EXISTS "place_upload_sessions_logo_idx" ON "payload"."place_upload_sessions" USING btree ("logo_id");
  CREATE INDEX IF NOT EXISTS "place_upload_sessions_hero_idx" ON "payload"."place_upload_sessions" USING btree ("hero_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DELETE FROM "payload"."place_upload_sessions" WHERE "business_id" IS NULL;
  ALTER TABLE "payload"."place_upload_sessions" DROP COLUMN IF EXISTS "logo_id";
  ALTER TABLE "payload"."place_upload_sessions" DROP COLUMN IF EXISTS "hero_id";
  ALTER TABLE "payload"."place_upload_sessions" ALTER COLUMN "business_id" SET NOT NULL;`)
}
