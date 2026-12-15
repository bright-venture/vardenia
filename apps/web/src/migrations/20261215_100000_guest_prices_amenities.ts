import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Guest prices and kind-specific amenities (15 December 2026).
 *
 * - Twenty amenities appended to the listing amenities enum (showers, lockers,
 *   lifeguard, food court, audio guide, comes to you...). Appended only: no
 *   existing value moves or changes.
 * - `businesses_guest_prices`: what a visitor pays, one row per kind of price
 *   (entry, child, per person, tickets from, day/week/month pass, minimum
 *   charge), in US dollars.
 * - `businesses.free_entry`: historic sites and festivals that charge nothing.
 *
 * Additive and idempotent: every existing listing is unchanged (no prices, not
 * free entry, the same amenities). ADD VALUE runs first and the new values are
 * not used in this migration, as Postgres requires inside a transaction.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'showers';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'lockers';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'changing-rooms';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'towels';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'women-only-hours';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'group-classes';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'personal-training';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'sunbeds';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'kids-pool';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'lifeguard';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'kids-play-area';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'food-court';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'cinema';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'prayer-room';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'guided-visits';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'audio-guide';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'gift-shop';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'equipment-provided';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'hotel-pickup';
  ALTER TYPE "payload"."enum_businesses_amenities" ADD VALUE IF NOT EXISTS 'comes-to-you';
  DO $$ BEGIN
    CREATE TYPE "payload"."enum_businesses_guest_prices_kind" AS ENUM('entry', 'per-person', 'child', 'ticket', 'day-pass', 'week-pass', 'month-pass', 'minimum-charge');
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;
  CREATE TABLE IF NOT EXISTS "payload"."businesses_guest_prices" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"kind" "payload"."enum_businesses_guest_prices_kind" NOT NULL,
  	"price" numeric NOT NULL
  );
  DO $$ BEGIN
    ALTER TABLE "payload"."businesses_guest_prices" ADD CONSTRAINT "businesses_guest_prices_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "payload"."businesses"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;
  CREATE INDEX IF NOT EXISTS "businesses_guest_prices_order_idx" ON "payload"."businesses_guest_prices" USING btree ("_order");
  CREATE INDEX IF NOT EXISTS "businesses_guest_prices_parent_id_idx" ON "payload"."businesses_guest_prices" USING btree ("_parent_id");
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "free_entry" boolean DEFAULT false;`)
}

/**
 * Back to sixteen amenities: rows using a new one are removed first (Postgres
 * cannot drop an enum value), then the type is rebuilt with the old values.
 */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "free_entry";
  DROP TABLE IF EXISTS "payload"."businesses_guest_prices" CASCADE;
  DROP TYPE IF EXISTS "payload"."enum_businesses_guest_prices_kind";
  DELETE FROM "payload"."businesses_amenities" WHERE "value"::text IN ('showers', 'lockers', 'changing-rooms', 'towels', 'women-only-hours', 'group-classes', 'personal-training', 'sunbeds', 'kids-pool', 'lifeguard', 'kids-play-area', 'food-court', 'cinema', 'prayer-room', 'guided-visits', 'audio-guide', 'gift-shop', 'equipment-provided', 'hotel-pickup', 'comes-to-you');
  ALTER TYPE "payload"."enum_businesses_amenities" RENAME TO "enum_businesses_amenities_old";
  CREATE TYPE "payload"."enum_businesses_amenities" AS ENUM('sea-view', 'mountain-view', 'pool', 'spa', 'valet-parking', 'free-parking', 'accessible', 'family-friendly', 'pet-friendly', 'outdoor-seating', 'live-music', 'alcohol', 'halal', 'vegetarian', 'wifi', 'air-conditioning');
  ALTER TABLE "payload"."businesses_amenities" ALTER COLUMN "value" SET DATA TYPE "payload"."enum_businesses_amenities" USING "value"::text::"payload"."enum_businesses_amenities";
  DROP TYPE "payload"."enum_businesses_amenities_old";`)
}
