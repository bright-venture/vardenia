import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Guest house packages: optional rules (10 December 2026, fields/stay):
 * exactly N nights, an arrival weekday, and the dates it is offered.
 * Hand-written, additive only; `IF NOT EXISTS` keeps it safe on a dev
 * database the schema push already changed.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload"."businesses_stay_packages" ADD COLUMN IF NOT EXISTS "nights" numeric;
  ALTER TABLE "payload"."businesses_stay_packages" ADD COLUMN IF NOT EXISTS "arrival_day" numeric;
  ALTER TABLE "payload"."businesses_stay_packages" ADD COLUMN IF NOT EXISTS "available_from" varchar;
  ALTER TABLE "payload"."businesses_stay_packages" ADD COLUMN IF NOT EXISTS "available_to" varchar;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload"."businesses_stay_packages" DROP COLUMN IF EXISTS "nights";
  ALTER TABLE "payload"."businesses_stay_packages" DROP COLUMN IF EXISTS "arrival_day";
  ALTER TABLE "payload"."businesses_stay_packages" DROP COLUMN IF EXISTS "available_from";
  ALTER TABLE "payload"."businesses_stay_packages" DROP COLUMN IF EXISTS "available_to";`)
}
