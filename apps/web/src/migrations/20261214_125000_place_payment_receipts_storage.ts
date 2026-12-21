import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * The two columns the storage plugin adds to a stored collection, which the
 * payment receipts table was created without (20261211_140000): `_objectkey`,
 * where the file sits in the private bucket, and `prefix`, its folder. A
 * database built only from migrations lacked them, so adding a receipt failed;
 * the old dev database had them only because its schema was pushed. Additive
 * and idempotent. The collection now declares both itself, so they no longer
 * depend on the bucket being configured.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."place_payment_receipts" ADD COLUMN IF NOT EXISTS "_objectkey" varchar;
  ALTER TABLE "payload"."place_payment_receipts" ADD COLUMN IF NOT EXISTS "prefix" varchar DEFAULT 'place-payment-receipts';`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."place_payment_receipts" DROP COLUMN IF EXISTS "prefix";
  ALTER TABLE "payload"."place_payment_receipts" DROP COLUMN IF EXISTS "_objectkey";`)
}
