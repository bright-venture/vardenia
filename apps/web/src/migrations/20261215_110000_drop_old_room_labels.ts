import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Drops the old "simple room labels" table (15 December 2026).
 *
 * `businesses_booking_room_types` held a hotel's first kind of room list:
 * names and a price, with no photos, rooms or availability. Real room types
 * (the `room_types` collection) replaced it on 18 November 2026; since then
 * the field has been hidden and staff-only, the booking form has offered none
 * of it, and nothing has written to it. The field is gone from the collection.
 *
 * `bookings.room_type` is a different thing and stays: it is the label a past
 * guest's booking carries, which is history.
 *
 * # Safe on production
 *
 * Production held no labels when this was written (checked by hand), so there
 * is nothing to lose. The check below still stops the whole migration if rows
 * turned up for a listing that has no room types to take their place. Migrations
 * run in one transaction (@payloadcms/drizzle migrate), so a stop changes
 * nothing, the deploy fails, and the message says which listings to look at.
 *
 * Deploy the code that no longer reads the table first (or in the same
 * release): until the new code is live, the old code still joins this table on
 * every full listing read.
 *
 * `down` recreates the table empty. The data is not restorable from a
 * migration; take a snapshot first if the table ever holds anything.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';

  DO $$
  DECLARE
    stranded text;
  BEGIN
    IF to_regclass('payload.businesses_booking_room_types') IS NOT NULL THEN
      SELECT string_agg(DISTINCT l._parent_id::text, ', ') INTO stranded
      FROM "payload"."businesses_booking_room_types" l
      WHERE NOT EXISTS (
        SELECT 1 FROM "payload"."room_types" t WHERE t.business_id = l._parent_id
      );
      IF stranded IS NOT NULL THEN
        RAISE EXCEPTION
          'Listings %s still hold old room labels and have no room types. Give them room types (the Rooms tab) first.',
          stranded;
      END IF;
    END IF;
  END $$;

  DROP TABLE IF EXISTS "payload"."businesses_booking_room_types" CASCADE;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';

  CREATE TABLE IF NOT EXISTS "payload"."businesses_booking_room_types" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "label" varchar,
    "note" varchar,
    "price" numeric
  );
  DO $$ BEGIN
    ALTER TABLE "payload"."businesses_booking_room_types"
      ADD CONSTRAINT "businesses_booking_room_types_parent_id_fk"
      FOREIGN KEY ("_parent_id") REFERENCES "payload"."businesses"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE INDEX IF NOT EXISTS "businesses_booking_room_types_order_idx" ON "payload"."businesses_booking_room_types" USING btree ("_order");
  CREATE INDEX IF NOT EXISTS "businesses_booking_room_types_parent_id_idx" ON "payload"."businesses_booking_room_types" USING btree ("_parent_id");`)
}
