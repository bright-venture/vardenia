import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Settings: the time to pay the downpayment is set in hours (1 December 2026).
 *
 * "Days to pay the downpayment" took whole days only, so staff could not give
 * less than one. It becomes "Hours to pay the downpayment"
 * (`magazine_places_downpayment_deadline_hours`, default 168 = 7 days). The
 * value already set is kept: days x 24. Deadlines already given to sent forms
 * are dates on each business and do not change.
 *
 * Idempotent: the copy runs only while the days column still exists. No .json
 * snapshot, like the migrations before it.
 *
 * `down` puts the days column back, rounded up to whole days (at least 1).
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."settings" ADD COLUMN IF NOT EXISTS "magazine_places_downpayment_deadline_hours" numeric DEFAULT 168;
  DO $$
  BEGIN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'payload' AND table_name = 'settings'
        AND column_name = 'magazine_places_downpayment_deadline_days'
    ) THEN
      UPDATE "payload"."settings"
        SET "magazine_places_downpayment_deadline_hours" = "magazine_places_downpayment_deadline_days" * 24
        WHERE "magazine_places_downpayment_deadline_days" IS NOT NULL;
      ALTER TABLE "payload"."settings" DROP COLUMN "magazine_places_downpayment_deadline_days";
    END IF;
  END $$;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload"."settings" ADD COLUMN IF NOT EXISTS "magazine_places_downpayment_deadline_days" numeric DEFAULT 7;
  UPDATE "payload"."settings"
    SET "magazine_places_downpayment_deadline_days" = GREATEST(1, CEIL("magazine_places_downpayment_deadline_hours" / 24.0))
    WHERE "magazine_places_downpayment_deadline_hours" IS NOT NULL;
  ALTER TABLE "payload"."settings" DROP COLUMN IF EXISTS "magazine_places_downpayment_deadline_hours";`)
}
