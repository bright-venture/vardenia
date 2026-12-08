import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * The website-only form's own time to pay (8 December 2026, lib/place-settings
 * firstPaymentHours).
 *
 * - settings.website_listing_payment_hours: hours after the website-only form
 *   is sent to pay the full price (Settings, Website listings tab). Default
 *   72; an empty value also reads as 72 in the code. Before this the form used
 *   the magazine's downpayment hours.
 *
 * Additive: one column with a default. `IF NOT EXISTS` makes it safe on a dev
 * database that already has it.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."settings" ADD COLUMN IF NOT EXISTS "website_listing_payment_hours" numeric DEFAULT 72;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  ALTER TABLE "payload"."settings" DROP COLUMN IF EXISTS "website_listing_payment_hours";`)
}
