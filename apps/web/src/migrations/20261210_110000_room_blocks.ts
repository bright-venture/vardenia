import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Room blocks (10 December 2026). Hand-written. Not applied by this change.
 *
 * Adds `room_blocks`: rooms a hotel took off sale itself for a booking made
 * outside Vardenia (see collections/RoomBlocks), and teaches the room
 * guarantee to subtract them, so two guests booking at once cannot take rooms
 * the hotel blocked. Only an addition and that function; no existing row
 * changes. `IF NOT EXISTS` keeps it safe on a dev database the schema push has
 * already changed.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE IF NOT EXISTS "payload"."room_blocks" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"room_type_id" integer NOT NULL,
  	"business_id" integer,
  	"starts_on" varchar NOT NULL,
  	"ends_on" varchar NOT NULL,
  	"rooms" numeric NOT NULL,
  	"note" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD COLUMN IF NOT EXISTS "room_blocks_id" integer;
  DO $$ BEGIN
    ALTER TABLE "payload"."room_blocks" ADD CONSTRAINT "room_blocks_room_type_id_room_types_id_fk" FOREIGN KEY ("room_type_id") REFERENCES "payload"."room_types"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN
    ALTER TABLE "payload"."room_blocks" ADD CONSTRAINT "room_blocks_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "payload"."businesses"("id") ON DELETE set null ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE INDEX IF NOT EXISTS "room_blocks_room_type_idx" ON "payload"."room_blocks" USING btree ("room_type_id");
  CREATE INDEX IF NOT EXISTS "room_blocks_business_idx" ON "payload"."room_blocks" USING btree ("business_id");
  CREATE INDEX IF NOT EXISTS "room_blocks_starts_on_idx" ON "payload"."room_blocks" USING btree ("starts_on");
  CREATE INDEX IF NOT EXISTS "room_blocks_ends_on_idx" ON "payload"."room_blocks" USING btree ("ends_on");
  CREATE INDEX IF NOT EXISTS "room_blocks_updated_at_idx" ON "payload"."room_blocks" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "room_blocks_created_at_idx" ON "payload"."room_blocks" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "roomType_startsOn_endsOn_idx1" ON "payload"."room_blocks" USING btree ("room_type_id","starts_on","ends_on");
  DO $$ BEGIN
    ALTER TABLE "payload"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_room_blocks_fk" FOREIGN KEY ("room_blocks_id") REFERENCES "payload"."room_blocks"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE INDEX IF NOT EXISTS "payload_locked_documents_rels_room_blocks_id_idx" ON "payload"."payload_locked_documents_rels" USING btree ("room_blocks_id");
  ALTER TABLE "payload"."room_blocks" ENABLE ROW LEVEL SECURITY;`)

  await db.execute(sql`
    CREATE OR REPLACE FUNCTION "payload".enforce_room_inventory_for(booking integer)
    RETURNS void AS $$
    DECLARE
      b record;
      line record;
      night date;
      total integer;
      allowed integer;
      blocked integer;
      taken integer;
      first_night date;
      last_night date;
    BEGIN
      SELECT x.id, x."start", x."end", x.status INTO b
      FROM "payload"."bookings" x WHERE x.id = booking;
      IF NOT FOUND OR b.status NOT IN ('pending', 'confirmed') THEN
        RETURN;
      END IF;

      first_night := (b."start" AT TIME ZONE 'Asia/Beirut')::date;
      last_night := GREATEST((b."end" AT TIME ZONE 'Asia/Beirut')::date - 1, first_night);

      FOR line IN
        SELECT r.room_type_id, sum(r."count")::integer AS wanted
        FROM "payload"."bookings_rooms" r
        WHERE r._parent_id = booking AND r.room_type_id IS NOT NULL
        GROUP BY r.room_type_id
        ORDER BY r.room_type_id
      LOOP
        PERFORM pg_advisory_xact_lock(hashtext('vardenia.room-type:' || line.room_type_id::text));

        SELECT COALESCE(t.rooms, 0)::integer INTO total
        FROM "payload"."room_types" t WHERE t.id = line.room_type_id;

        FOR night IN
          SELECT d::date FROM generate_series(first_night, last_night, interval '1 day') AS d
        LOOP
          SELECT LEAST(COALESCE(a.rooms, 0)::integer, COALESCE(total, 0)) INTO allowed
          FROM "payload"."room_availability" a
          WHERE a.room_type_id = line.room_type_id
            AND a.starts_on <= to_char(night, 'YYYY-MM-DD')
            AND a.ends_on >= to_char(night, 'YYYY-MM-DD')
          ORDER BY a.id DESC
          LIMIT 1;
          IF NOT FOUND THEN
            allowed := 0;
          END IF;

          -- Rooms the hotel took off sale itself that night.
          SELECT COALESCE(sum(k.rooms), 0)::integer INTO blocked
          FROM "payload"."room_blocks" k
          WHERE k.room_type_id = line.room_type_id
            AND k.starts_on <= to_char(night, 'YYYY-MM-DD')
            AND k.ends_on >= to_char(night, 'YYYY-MM-DD');

          SELECT COALESCE(sum(r."count"), 0)::integer INTO taken
          FROM "payload"."bookings_rooms" r
          JOIN "payload"."bookings" x ON x.id = r._parent_id
          WHERE r.room_type_id = line.room_type_id
            AND x.id <> booking
            AND x.status IN ('pending', 'confirmed')
            AND (x."start" AT TIME ZONE 'Asia/Beirut')::date <= night
            AND GREATEST(
                  (x."end" AT TIME ZONE 'Asia/Beirut')::date,
                  (x."start" AT TIME ZONE 'Asia/Beirut')::date + 1
                ) > night;

          IF taken + blocked + line.wanted > COALESCE(allowed, 0) THEN
            RAISE EXCEPTION
              'There are not enough rooms of that type left for those dates.'
              USING ERRCODE = 'check_violation';
          END IF;
        END LOOP;
      END LOOP;
    END;
    $$ LANGUAGE plpgsql;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // The room guarantee as it was, without blocks; then the table goes.
  await db.execute(sql`
    CREATE OR REPLACE FUNCTION "payload".enforce_room_inventory_for(booking integer)
    RETURNS void AS $$
    DECLARE
      b record;
      line record;
      night date;
      total integer;
      allowed integer;
      taken integer;
      first_night date;
      last_night date;
    BEGIN
      SELECT x.id, x."start", x."end", x.status INTO b
      FROM "payload"."bookings" x WHERE x.id = booking;
      IF NOT FOUND OR b.status NOT IN ('pending', 'confirmed') THEN
        RETURN;
      END IF;

      first_night := (b."start" AT TIME ZONE 'Asia/Beirut')::date;
      last_night := GREATEST((b."end" AT TIME ZONE 'Asia/Beirut')::date - 1, first_night);

      FOR line IN
        SELECT r.room_type_id, sum(r."count")::integer AS wanted
        FROM "payload"."bookings_rooms" r
        WHERE r._parent_id = booking AND r.room_type_id IS NOT NULL
        GROUP BY r.room_type_id
        ORDER BY r.room_type_id
      LOOP
        PERFORM pg_advisory_xact_lock(hashtext('vardenia.room-type:' || line.room_type_id::text));

        SELECT COALESCE(t.rooms, 0)::integer INTO total
        FROM "payload"."room_types" t WHERE t.id = line.room_type_id;

        FOR night IN
          SELECT d::date FROM generate_series(first_night, last_night, interval '1 day') AS d
        LOOP
          SELECT LEAST(COALESCE(a.rooms, 0)::integer, COALESCE(total, 0)) INTO allowed
          FROM "payload"."room_availability" a
          WHERE a.room_type_id = line.room_type_id
            AND a.starts_on <= to_char(night, 'YYYY-MM-DD')
            AND a.ends_on >= to_char(night, 'YYYY-MM-DD')
          ORDER BY a.id DESC
          LIMIT 1;
          IF NOT FOUND THEN
            allowed := 0;
          END IF;

          SELECT COALESCE(sum(r."count"), 0)::integer INTO taken
          FROM "payload"."bookings_rooms" r
          JOIN "payload"."bookings" x ON x.id = r._parent_id
          WHERE r.room_type_id = line.room_type_id
            AND x.id <> booking
            AND x.status IN ('pending', 'confirmed')
            AND (x."start" AT TIME ZONE 'Asia/Beirut')::date <= night
            AND GREATEST(
                  (x."end" AT TIME ZONE 'Asia/Beirut')::date,
                  (x."start" AT TIME ZONE 'Asia/Beirut')::date + 1
                ) > night;

          IF taken + line.wanted > COALESCE(allowed, 0) THEN
            RAISE EXCEPTION
              'There are not enough rooms of that type left for those dates.'
              USING ERRCODE = 'check_violation';
          END IF;
        END LOOP;
      END LOOP;
    END;
    $$ LANGUAGE plpgsql;
  `)
  await db.execute(sql`
   ALTER TABLE "payload"."payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_room_blocks_fk";
  DROP INDEX IF EXISTS "payload"."payload_locked_documents_rels_room_blocks_id_idx";
  ALTER TABLE "payload"."payload_locked_documents_rels" DROP COLUMN IF EXISTS "room_blocks_id";
  DROP TABLE IF EXISTS "payload"."room_blocks" CASCADE;`)
}
