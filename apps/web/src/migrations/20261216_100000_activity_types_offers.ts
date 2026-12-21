import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Activities (16 December 2026): the kinds of activity a listing offers
 * (skydiving, scuba diving, horse riding...) and a price list, one line per
 * thing it sells, each with its duration, minimum age, level and prices.
 * Lines on the listing page, not listings of their own.
 *
 * A listing under Activities that already had a "Per person" guest price
 * keeps it, as one line named "Per person" carrying its child price, its
 * duration and its minimum age. The old guest price rows and visit columns
 * stay (tours still use duration); activities simply stop showing them.
 * Additive otherwise.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DO $$ BEGIN
    CREATE TYPE "payload"."enum_businesses_visit_activity_types" AS ENUM('skydiving', 'paragliding', 'zip-line', 'hot-air-balloon', 'scuba-diving', 'snorkelling', 'jet-ski', 'kayaking', 'paddle-board', 'rafting', 'sailing', 'boat-trips', 'fishing', 'horse-riding', 'hiking', 'rock-climbing', 'caving', 'quad-biking', 'mountain-biking', 'archery', 'paintball', 'karting', 'skiing', 'snowboarding', 'snowshoeing', 'cooking-class', 'wine-tasting', 'pottery-crafts', 'escape-room');
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;
  DO $$ BEGIN
    CREATE TYPE "payload"."enum_businesses_visit_activity_offers_activity_type" AS ENUM('skydiving', 'paragliding', 'zip-line', 'hot-air-balloon', 'scuba-diving', 'snorkelling', 'jet-ski', 'kayaking', 'paddle-board', 'rafting', 'sailing', 'boat-trips', 'fishing', 'horse-riding', 'hiking', 'rock-climbing', 'caving', 'quad-biking', 'mountain-biking', 'archery', 'paintball', 'karting', 'skiing', 'snowboarding', 'snowshoeing', 'cooking-class', 'wine-tasting', 'pottery-crafts', 'escape-room');
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;
  DO $$ BEGIN
    CREATE TYPE "payload"."enum_businesses_visit_activity_offers_level" AS ENUM('beginners', 'experienced');
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;
  CREATE TABLE IF NOT EXISTS "payload"."businesses_visit_activity_types" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "payload"."enum_businesses_visit_activity_types",
  	"id" serial PRIMARY KEY NOT NULL
  );
  DO $$ BEGIN
    ALTER TABLE "payload"."businesses_visit_activity_types" ADD CONSTRAINT "businesses_visit_activity_types_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "payload"."businesses"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;
  CREATE INDEX IF NOT EXISTS "businesses_visit_activity_types_order_idx" ON "payload"."businesses_visit_activity_types" USING btree ("order");
  CREATE INDEX IF NOT EXISTS "businesses_visit_activity_types_parent_idx" ON "payload"."businesses_visit_activity_types" USING btree ("parent_id");
  ALTER TABLE "payload"."businesses_visit_activity_types" ENABLE ROW LEVEL SECURITY;
  CREATE TABLE IF NOT EXISTS "payload"."businesses_visit_activity_offers" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"activity_type" "payload"."enum_businesses_visit_activity_offers_activity_type",
  	"duration_hours" numeric,
  	"min_age" numeric,
  	"level" "payload"."enum_businesses_visit_activity_offers_level",
  	"price" numeric NOT NULL,
  	"child_price" numeric
  );
  DO $$ BEGIN
    ALTER TABLE "payload"."businesses_visit_activity_offers" ADD CONSTRAINT "businesses_visit_activity_offers_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "payload"."businesses"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;
  CREATE INDEX IF NOT EXISTS "businesses_visit_activity_offers_order_idx" ON "payload"."businesses_visit_activity_offers" USING btree ("_order");
  CREATE INDEX IF NOT EXISTS "businesses_visit_activity_offers_parent_id_idx" ON "payload"."businesses_visit_activity_offers" USING btree ("_parent_id");
  ALTER TABLE "payload"."businesses_visit_activity_offers" ENABLE ROW LEVEL SECURITY;
  INSERT INTO "payload"."businesses_visit_activity_offers"
    ("_order", "_parent_id", "id", "name", "duration_hours", "min_age", "price", "child_price")
  SELECT 1, b."id", substr(md5(b."id"::text || '-activity-offer'), 1, 24), 'Per person',
    b."visit_duration_hours", b."visit_min_age", adult."price", child."price"
  FROM "payload"."businesses" b
  JOIN "payload"."businesses_guest_prices" adult
    ON adult."_parent_id" = b."id" AND adult."kind" = 'per-person' AND adult."price" > 0
  LEFT JOIN "payload"."businesses_guest_prices" child
    ON child."_parent_id" = b."id" AND child."kind" = 'child' AND child."price" > 0
  WHERE EXISTS (
    SELECT 1 FROM "payload"."businesses_subcategories" s
    WHERE s."parent_id" = b."id" AND s."value" = 'activities'
  )
  AND NOT EXISTS (
    SELECT 1 FROM "payload"."businesses_visit_activity_offers" o WHERE o."_parent_id" = b."id"
  )
  ON CONFLICT ("id") DO NOTHING;`)
}

/** The new tables and types go; the guest prices they were copied from never left. */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DROP TABLE IF EXISTS "payload"."businesses_visit_activity_offers" CASCADE;
  DROP TABLE IF EXISTS "payload"."businesses_visit_activity_types" CASCADE;
  DROP TYPE IF EXISTS "payload"."enum_businesses_visit_activity_offers_level";
  DROP TYPE IF EXISTS "payload"."enum_businesses_visit_activity_offers_activity_type";
  DROP TYPE IF EXISTS "payload"."enum_businesses_visit_activity_types";`)
}
