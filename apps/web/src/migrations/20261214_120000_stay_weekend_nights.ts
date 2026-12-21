import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Guest houses: the owner chooses the weekend nights (14 December 2026,
 * fields/stay `weekendNights`). Hand-written. Additive only: one nullable text
 * column; empty means Friday and Saturday nights, as before, so no price
 * changes. `IF NOT EXISTS` keeps it safe on a dev database already pushed.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "stay_weekend_nights" varchar;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "stay_weekend_nights";`)
}
