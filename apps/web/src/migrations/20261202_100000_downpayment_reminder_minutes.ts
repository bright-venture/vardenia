import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Settings: the downpayment reminder is set in minutes (2 December 2026).
 *
 * "Downpayment reminder (day)" no longer fitted a deadline given in hours. It
 * becomes "Downpayment reminder (minutes)"
 * (`magazine_places_downpayment_reminder_minutes`, default 7200 = 5 days). The
 * value already set is kept: days x 1440 (0 stays 0, no reminder).
 *
 * Idempotent: the copy runs only while the day column still exists. No .json
 * snapshot, like the migration before it.
 *
 * `down` puts the day column back, rounded down to whole days.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."settings" ADD COLUMN IF NOT EXISTS "magazine_places_downpayment_reminder_minutes" numeric DEFAULT 7200;
  DO $$
  BEGIN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'payload' AND table_name = 'settings'
        AND column_name = 'magazine_places_downpayment_reminder_day'
    ) THEN
      UPDATE "payload"."settings"
        SET "magazine_places_downpayment_reminder_minutes" = "magazine_places_downpayment_reminder_day" * 1440
        WHERE "magazine_places_downpayment_reminder_day" IS NOT NULL;
      ALTER TABLE "payload"."settings" DROP COLUMN "magazine_places_downpayment_reminder_day";
    END IF;
  END $$;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload"."settings" ADD COLUMN IF NOT EXISTS "magazine_places_downpayment_reminder_day" numeric DEFAULT 5;
  UPDATE "payload"."settings"
    SET "magazine_places_downpayment_reminder_day" = FLOOR("magazine_places_downpayment_reminder_minutes" / 1440.0)
    WHERE "magazine_places_downpayment_reminder_minutes" IS NOT NULL;
  ALTER TABLE "payload"."settings" DROP COLUMN IF EXISTS "magazine_places_downpayment_reminder_minutes";`)
}
