import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Restaurant booking (4 December 2026, plan Task 4): no capacity, the owner
 * decides. Hand-written. Not applied by this change.
 *
 * - "payload".enforce_booking_capacity(): the seating trigger function
 *   (src/migrations-sql/seating-capacity-trigger.sql, installed by
 *   20261121_134843_core_backend) with one early RETURN NEW for a restaurant
 *   (filed under 'restaurants', not under 'getaways': core isRestaurantListing).
 *   Every other path - room bookings, guest houses, other listings, the area
 *   branch - is the file's text unchanged. The trigger already calls this
 *   function, so it is not recreated.
 * - businesses.booking_cancellation_notice_hours and booking_duration_mode:
 *   the `booking` group's cancellationNoticeHours and durationMode
 *   (fields/bookingRules). `numeric`, as Payload stores a number field and as
 *   every other booking rule is stored.
 * - bookings.duration_mode and bookings.availability_today: for the Bookings
 *   fields durationMode (Task 8) and availabilityToday (Task 5). The select has
 *   its own enum, named after its table as Payload names it, with the same
 *   values as the listing's.
 * - businesses_seating_areas.tables may now be empty: a restaurant no longer
 *   gives a number of tables (core seatingAreasProblem). The column and its
 *   numbers stay.
 *
 * `IF NOT EXISTS` everywhere, so it is safe on a dev database the schema push
 * already changed. `down` restores the previous function verbatim, drops the
 * columns and types, and gives an area without tables 1 table before making
 * the column required again.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DO $$
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'enum_businesses_booking_duration_mode' AND n.nspname = 'payload') THEN
      CREATE TYPE "payload"."enum_businesses_booking_duration_mode" AS ENUM('2h', 'open');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'enum_bookings_duration_mode' AND n.nspname = 'payload') THEN
      CREATE TYPE "payload"."enum_bookings_duration_mode" AS ENUM('2h', 'open');
    END IF;
  END $$;
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "booking_cancellation_notice_hours" numeric;
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "booking_duration_mode" "payload"."enum_businesses_booking_duration_mode";
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "duration_mode" "payload"."enum_bookings_duration_mode";
  ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "availability_today" varchar;
  ALTER TABLE "payload"."businesses_seating_areas" ALTER COLUMN "tables" DROP NOT NULL;`)

  await db.execute(sql`
SET LOCAL lock_timeout = '5s';
CREATE OR REPLACE FUNCTION "payload".enforce_booking_capacity()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Verbatim copy of the function in src/migrations-sql/seating-capacity-trigger.sql.
  await db.execute(sql`
SET LOCAL lock_timeout = '5s';
CREATE OR REPLACE FUNCTION "payload".enforce_booking_capacity()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql;`)

  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  UPDATE "payload"."businesses_seating_areas" SET "tables" = 1 WHERE "tables" IS NULL;
  ALTER TABLE "payload"."businesses_seating_areas" ALTER COLUMN "tables" SET NOT NULL;
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "availability_today";
  ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "duration_mode";
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "booking_duration_mode";
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "booking_cancellation_notice_hours";
  DROP TYPE IF EXISTS "payload"."enum_bookings_duration_mode";
  DROP TYPE IF EXISTS "payload"."enum_businesses_booking_duration_mode";`)
}
