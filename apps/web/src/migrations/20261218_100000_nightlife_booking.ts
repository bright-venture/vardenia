import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Nightlife booking (18 December 2026; spec
 * docs/superpowers/specs/2026-12-17-nightlife-booking-design.md).
 *
 * Listing side: a nightlife venue's table types, packages, extras and house
 * rules (`nightlife`), and three optional columns on event nights (kind of
 * night, start time, bookings closed). Booking side: the `nightlife` group
 * on bookings (event, table type, package, extra, occasion, rules accepted).
 * Capacity trigger (approved by the owner, 18 December 2026): a nightlife venue
 * has no capacity, like a restaurant. "payload".enforce_booking_capacity() is
 * replaced by the restaurant version with one condition widened
 * (restaurants -> restaurants or nightlife); `down` restores the restaurant
 * version verbatim. CREATE OR REPLACE drops the fixed search_path set by
 * 20261215_100000_function_search_path, so both versions carry it in the
 * function header.
 *
 * Additive only: every column is nullable or has a default and every table is
 * new, so no existing listing, booking or other service changes. Each new
 * table has row level security on, like the migrations before it.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';

  DO $$ BEGIN
    CREATE TYPE "payload"."enum_businesses_visit_event_nights_type" AS ENUM('live-dj', 'live-band', 'one-man-show', 'karaoke', 'ladies-night', 'themed-party', 'oriental-night', 'comedy', 'dinner-show', 'open-mic', 'other');
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;
  DO $$ BEGIN
    CREATE TYPE "payload"."enum_bookings_nightlife_event_type" AS ENUM('live-dj', 'live-band', 'one-man-show', 'karaoke', 'ladies-night', 'themed-party', 'oriental-night', 'comedy', 'dinner-show', 'open-mic', 'other');
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;
  DO $$ BEGIN
    CREATE TYPE "payload"."enum_businesses_nightlife_packages_unit" AS ENUM('per-table', 'per-guest');
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;
  DO $$ BEGIN
    CREATE TYPE "payload"."enum_businesses_nightlife_extras_unit" AS ENUM('per-table', 'per-guest', 'each');
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;

  ALTER TABLE "payload"."businesses_visit_event_nights" ADD COLUMN IF NOT EXISTS "type" "payload"."enum_businesses_visit_event_nights_type";
  ALTER TABLE "payload"."businesses_visit_event_nights" ADD COLUMN IF NOT EXISTS "start_time" varchar;
  ALTER TABLE "payload"."businesses_visit_event_nights" ADD COLUMN IF NOT EXISTS "closed" boolean DEFAULT false;

  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "nightlife_rules_min_age" numeric;
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "nightlife_rules_hold_minutes" numeric;
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "nightlife_rules_dress_code" varchar;

  CREATE TABLE IF NOT EXISTS "payload"."businesses_nightlife_table_types" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"note" varchar,
  	"min_seats" numeric,
  	"max_seats" numeric
  );
  DO $$ BEGIN
    ALTER TABLE "payload"."businesses_nightlife_table_types" ADD CONSTRAINT "businesses_nightlife_table_types_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "payload"."businesses"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;
  CREATE INDEX IF NOT EXISTS "businesses_nightlife_table_types_order_idx" ON "payload"."businesses_nightlife_table_types" USING btree ("_order");
  CREATE INDEX IF NOT EXISTS "businesses_nightlife_table_types_parent_id_idx" ON "payload"."businesses_nightlife_table_types" USING btree ("_parent_id");
  ALTER TABLE "payload"."businesses_nightlife_table_types" ENABLE ROW LEVEL SECURITY;

  CREATE TABLE IF NOT EXISTS "payload"."businesses_nightlife_packages" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"description" varchar,
  	"drinks" varchar,
  	"price" numeric NOT NULL,
  	"unit" "payload"."enum_businesses_nightlife_packages_unit" DEFAULT 'per-table' NOT NULL,
  	"min_guests" numeric,
  	"max_guests" numeric,
  	"nights" jsonb,
  	"active" boolean DEFAULT true
  );
  DO $$ BEGIN
    ALTER TABLE "payload"."businesses_nightlife_packages" ADD CONSTRAINT "businesses_nightlife_packages_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "payload"."businesses"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;
  CREATE INDEX IF NOT EXISTS "businesses_nightlife_packages_order_idx" ON "payload"."businesses_nightlife_packages" USING btree ("_order");
  CREATE INDEX IF NOT EXISTS "businesses_nightlife_packages_parent_id_idx" ON "payload"."businesses_nightlife_packages" USING btree ("_parent_id");
  ALTER TABLE "payload"."businesses_nightlife_packages" ENABLE ROW LEVEL SECURITY;

  CREATE TABLE IF NOT EXISTS "payload"."businesses_nightlife_extras" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"price" numeric NOT NULL,
  	"unit" "payload"."enum_businesses_nightlife_extras_unit" DEFAULT 'each' NOT NULL,
  	"active" boolean DEFAULT true
  );
  DO $$ BEGIN
    ALTER TABLE "payload"."businesses_nightlife_extras" ADD CONSTRAINT "businesses_nightlife_extras_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "payload"."businesses"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;
  CREATE INDEX IF NOT EXISTS "businesses_nightlife_extras_order_idx" ON "payload"."businesses_nightlife_extras" USING btree ("_order");
  CREATE INDEX IF NOT EXISTS "businesses_nightlife_extras_parent_id_idx" ON "payload"."businesses_nightlife_extras" USING btree ("_parent_id");
  ALTER TABLE "payload"."businesses_nightlife_extras" ENABLE ROW LEVEL SECURITY;

  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "nightlife_event_name" varchar;
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "nightlife_event_type" "payload"."enum_bookings_nightlife_event_type";
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "nightlife_table_type_id" varchar;
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "nightlife_table_type_name" varchar;
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "nightlife_smoking" boolean;
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "nightlife_occasion" varchar;
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "nightlife_package_id" varchar;
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "nightlife_extra_id" varchar;
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "nightlife_rules_accepted_at" timestamp(3) with time zone;
  `)

  await db.execute(sql`
SET LOCAL lock_timeout = '5s';
CREATE OR REPLACE FUNCTION "payload".enforce_booking_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, payload
AS $$
DECLARE
  allowed integer;
  taken integer;
  has_areas boolean;
BEGIN
  IF NEW.status NOT IN ('pending', 'confirmed') THEN
    RETURN NEW;
  END IF;

  -- A hotel booking with rooms is counted against its room types instead.
  IF COALESCE(NEW.room_count, 0) > 0 THEN
    RETURN NEW;
  END IF;

  -- Restaurant booking (4 December 2026) and nightlife (18 December 2026): a
  -- restaurant or a nightlife venue has no capacity; the
  -- owner confirms or declines each request (lib/restaurant-booking
  -- checkRestaurantRequest). The same restaurant as core isRestaurantListing
  -- and canHaveSeatingAreas: filed under 'restaurants' and not under
  -- 'getaways' (a guest house also filed as a restaurant is still one
  -- property, capacity 1, below). Before the lock and the area branch, so a
  -- seating area without a number of tables is never counted.
  IF EXISTS (
    SELECT 1 FROM "payload"."businesses_subcategories" r
    WHERE r.parent_id = NEW.business_id
      AND r.value::text IN ('restaurants', 'nightlife')
  ) AND NOT EXISTS (
    SELECT 1 FROM "payload"."businesses_subcategories" w
    WHERE w.parent_id = NEW.business_id
      AND w.value::text = 'getaways'
  ) THEN
    RETURN NEW;
  END IF;

  -- Serialises concurrent writes for this listing only. Held until commit.
  PERFORM pg_advisory_xact_lock(hashtext('vardenia.booking:' || NEW.business_id::text));

  IF NEW.area IS NULL THEN
    SELECT COALESCE(b.booking_capacity, 1) INTO allowed
    FROM "payload"."businesses" b
    WHERE b.id = NEW.business_id;

    IF allowed IS NULL THEN
      allowed := 1;
    END IF;

    -- A guest house (filed under 'getaways') is one property: one stay at a
    -- time, whatever booking_capacity says (Task 6 ruling; lib/stay-booking
    -- does the same in the app). Legacy getaways stored with a capacity above
    -- 1 can therefore not be double-booked by two racing requests.
    IF EXISTS (
      SELECT 1 FROM "payload"."businesses_subcategories" g
      WHERE g.parent_id = NEW.business_id
        AND g.value::text = 'getaways'
    ) THEN
      allowed := 1;
    END IF;

    has_areas := EXISTS (
      SELECT 1 FROM "payload"."businesses_seating_areas" s
      WHERE s._parent_id = NEW.business_id
    );

    SELECT count(*) INTO taken
    FROM "payload"."bookings" x
    WHERE x.business_id = NEW.business_id
      AND x.id IS DISTINCT FROM NEW.id
      AND x.status IN ('pending', 'confirmed')
      AND COALESCE(x.room_count, 0) = 0
      AND (NOT has_areas OR x.area IS NULL)
      AND x."start" < NEW."end"
      AND x."end" > NEW."start";
  ELSE
    -- min(): a duplicate key (refused on save) counts its smaller row.
    -- floor(): tables is numeric; a fractional value (refused on save, and by
    -- the optional CHECK below) never rounds up into an extra table.
    SELECT floor(min(s.tables))::integer INTO allowed
    FROM "payload"."businesses_seating_areas" s
    WHERE s._parent_id = NEW.business_id
      AND (s.setting::text || CASE WHEN s.smoking THEN '-smoking' ELSE '' END) = NEW.area::text;

    IF allowed IS NULL THEN
      RAISE EXCEPTION
        'This seating area is not offered here.'
        USING ERRCODE = 'check_violation';
    END IF;

    SELECT count(*) INTO taken
    FROM "payload"."bookings" x
    WHERE x.business_id = NEW.business_id
      AND x.id IS DISTINCT FROM NEW.id
      AND x.status IN ('pending', 'confirmed')
      AND COALESCE(x.room_count, 0) = 0
      AND x.area = NEW.area
      AND x."start" < NEW."end"
      AND x."end" > NEW."start";
  END IF;

  IF taken >= allowed THEN
    RAISE EXCEPTION
      'This place is fully booked at that time.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "nightlife_event_name";
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "nightlife_event_type";
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "nightlife_table_type_id";
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "nightlife_table_type_name";
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "nightlife_smoking";
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "nightlife_occasion";
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "nightlife_package_id";
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "nightlife_extra_id";
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "nightlife_rules_accepted_at";
  DROP TYPE IF EXISTS "payload"."enum_bookings_nightlife_event_type";
  DROP TABLE IF EXISTS "payload"."businesses_nightlife_table_types" CASCADE;
  DROP TABLE IF EXISTS "payload"."businesses_nightlife_packages" CASCADE;
  DROP TABLE IF EXISTS "payload"."businesses_nightlife_extras" CASCADE;
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "nightlife_rules_min_age";
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "nightlife_rules_hold_minutes";
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "nightlife_rules_dress_code";
  ALTER TABLE "payload"."businesses_visit_event_nights" DROP COLUMN IF EXISTS "type";
  ALTER TABLE "payload"."businesses_visit_event_nights" DROP COLUMN IF EXISTS "start_time";
  ALTER TABLE "payload"."businesses_visit_event_nights" DROP COLUMN IF EXISTS "closed";
  DROP TYPE IF EXISTS "payload"."enum_businesses_visit_event_nights_type";
  DROP TYPE IF EXISTS "payload"."enum_businesses_nightlife_packages_unit";
  DROP TYPE IF EXISTS "payload"."enum_businesses_nightlife_extras_unit";
  `)

  await db.execute(sql`
SET LOCAL lock_timeout = '5s';
CREATE OR REPLACE FUNCTION "payload".enforce_booking_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, payload
AS $$
DECLARE
  allowed integer;
  taken integer;
  has_areas boolean;
BEGIN
  IF NEW.status NOT IN ('pending', 'confirmed') THEN
    RETURN NEW;
  END IF;

  -- A hotel booking with rooms is counted against its room types instead.
  IF COALESCE(NEW.room_count, 0) > 0 THEN
    RETURN NEW;
  END IF;

  -- Restaurant booking (4 December 2026): a restaurant has no capacity; the
  -- owner confirms or declines each request (lib/restaurant-booking
  -- checkRestaurantRequest). The same restaurant as core isRestaurantListing
  -- and canHaveSeatingAreas: filed under 'restaurants' and not under
  -- 'getaways' (a guest house also filed as a restaurant is still one
  -- property, capacity 1, below). Before the lock and the area branch, so a
  -- seating area without a number of tables is never counted.
  IF EXISTS (
    SELECT 1 FROM "payload"."businesses_subcategories" r
    WHERE r.parent_id = NEW.business_id
      AND r.value::text = 'restaurants'
  ) AND NOT EXISTS (
    SELECT 1 FROM "payload"."businesses_subcategories" w
    WHERE w.parent_id = NEW.business_id
      AND w.value::text = 'getaways'
  ) THEN
    RETURN NEW;
  END IF;

  -- Serialises concurrent writes for this listing only. Held until commit.
  PERFORM pg_advisory_xact_lock(hashtext('vardenia.booking:' || NEW.business_id::text));

  IF NEW.area IS NULL THEN
    SELECT COALESCE(b.booking_capacity, 1) INTO allowed
    FROM "payload"."businesses" b
    WHERE b.id = NEW.business_id;

    IF allowed IS NULL THEN
      allowed := 1;
    END IF;

    -- A guest house (filed under 'getaways') is one property: one stay at a
    -- time, whatever booking_capacity says (Task 6 ruling; lib/stay-booking
    -- does the same in the app). Legacy getaways stored with a capacity above
    -- 1 can therefore not be double-booked by two racing requests.
    IF EXISTS (
      SELECT 1 FROM "payload"."businesses_subcategories" g
      WHERE g.parent_id = NEW.business_id
        AND g.value::text = 'getaways'
    ) THEN
      allowed := 1;
    END IF;

    has_areas := EXISTS (
      SELECT 1 FROM "payload"."businesses_seating_areas" s
      WHERE s._parent_id = NEW.business_id
    );

    SELECT count(*) INTO taken
    FROM "payload"."bookings" x
    WHERE x.business_id = NEW.business_id
      AND x.id IS DISTINCT FROM NEW.id
      AND x.status IN ('pending', 'confirmed')
      AND COALESCE(x.room_count, 0) = 0
      AND (NOT has_areas OR x.area IS NULL)
      AND x."start" < NEW."end"
      AND x."end" > NEW."start";
  ELSE
    -- min(): a duplicate key (refused on save) counts its smaller row.
    -- floor(): tables is numeric; a fractional value (refused on save, and by
    -- the optional CHECK below) never rounds up into an extra table.
    SELECT floor(min(s.tables))::integer INTO allowed
    FROM "payload"."businesses_seating_areas" s
    WHERE s._parent_id = NEW.business_id
      AND (s.setting::text || CASE WHEN s.smoking THEN '-smoking' ELSE '' END) = NEW.area::text;

    IF allowed IS NULL THEN
      RAISE EXCEPTION
        'This seating area is not offered here.'
        USING ERRCODE = 'check_violation';
    END IF;

    SELECT count(*) INTO taken
    FROM "payload"."bookings" x
    WHERE x.business_id = NEW.business_id
      AND x.id IS DISTINCT FROM NEW.id
      AND x.status IN ('pending', 'confirmed')
      AND COALESCE(x.room_count, 0) = 0
      AND x.area = NEW.area
      AND x."start" < NEW."end"
      AND x."end" > NEW."start";
  END IF;

  IF taken >= allowed THEN
    RAISE EXCEPTION
      'This place is fully booked at that time.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;`)
}
