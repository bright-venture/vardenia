import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Drops the listing price range, $ to $$$$ (22 December 2026). Hand-written.
 *
 * Nobody filled it in, a visitor never saw it, and it only nudged which
 * "similar places" showed first. Guest prices say what a visitor pays. The
 * column goes with its index, then its enum type. `down` puts all three back,
 * empty.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "price_range";
  DROP TYPE IF EXISTS "payload"."enum_businesses_price_range";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DO $$ BEGIN
    CREATE TYPE "payload"."enum_businesses_price_range" AS ENUM('1', '2', '3', '4');
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "price_range" "payload"."enum_businesses_price_range";
  CREATE INDEX IF NOT EXISTS "businesses_price_range_idx" ON "payload"."businesses" USING btree ("price_range");`)
}
