import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Photos from the public business form are no longer public until a published
 * listing uses them (security audit, 16 December 2026).
 *
 * The form saves them with no uploader, so the read rule took them for team
 * photos and /api/media listed every applicant's logo and main photo with the
 * business name, drafts and rejected applications included. A new checkbox,
 * `from_form`, marks them; access mediaRead hides a ticked photo from everyone
 * but staff until hooks/markMediaAttached ticks `attached` on publish.
 *
 * Existing rows are ticked from what can be proved: a "supplied" photo with
 * no partner uploader that a form session created (`place_upload_sessions`
 * media ids) or that is the logo or main photo of a listing that came through
 * the form (`submission_status` set). Those already on a published listing
 * are marked attached in the same step, so no live page loses a photo.
 *
 * Additive: one column, then two updates on `media`.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."media" ADD COLUMN IF NOT EXISTS "from_form" boolean DEFAULT false;

  WITH session_media AS (
    SELECT (value)::integer AS id
    FROM "payload"."place_upload_sessions" s,
      LATERAL jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(s."media_ids"::jsonb) = 'array' THEN s."media_ids"::jsonb ELSE '[]'::jsonb END
      ) AS value
    WHERE value ~ '^[0-9]+$'
  ),
  form_listing_media AS (
    SELECT "logo_id" AS id FROM "payload"."businesses"
      WHERE "submission_status" IS NOT NULL AND "logo_id" IS NOT NULL
    UNION
    SELECT "hero_image_id" FROM "payload"."businesses"
      WHERE "submission_status" IS NOT NULL AND "hero_image_id" IS NOT NULL
  )
  UPDATE "payload"."media" m
    SET "from_form" = true
    WHERE m."uploaded_by_id" IS NULL
      AND m."usage_rights" = 'supplied'
      AND (m."id" IN (SELECT id FROM session_media) OR m."id" IN (SELECT id FROM form_listing_media));

  UPDATE "payload"."media" m
    SET "attached" = true
    WHERE m."from_form" = true
      AND m."attached" IS DISTINCT FROM true
      AND EXISTS (
        SELECT 1 FROM "payload"."businesses" b
        WHERE (b."logo_id" = m."id" OR b."hero_image_id" = m."id")
          AND b."_status" = 'published'
          AND b."deleted_at" IS NULL
      );
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // The `attached` ticks stay: those photos are on published listings.
  await db.execute(sql`
  ALTER TABLE "payload"."media" DROP COLUMN IF EXISTS "from_form";
  `)
}
