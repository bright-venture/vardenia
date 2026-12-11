import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Guest houses: weekend price, cleaning fee, cleaning nights and seasons
 * (10 December 2026, fields/stay). Hand-written. Not applied by this change.
 *
 * Additive only: three nullable columns on businesses and one array table,
 * shaped like businesses_stay_packages. `IF NOT EXISTS` keeps it safe on a
 * dev database the schema push already changed.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "stay_weekend_price" numeric;
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "stay_cleaning_fee" numeric;
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "stay_cleaning_nights" numeric DEFAULT 0;
  CREATE TABLE IF NOT EXISTS "payload"."businesses_stay_seasons" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"starts_on" varchar NOT NULL,
  	"ends_on" varchar NOT NULL,
  	"nightly_price" numeric NOT NULL,
  	"weekend_price" numeric
  );
  DO $$ BEGIN
    ALTER TABLE "payload"."businesses_stay_seasons" ADD CONSTRAINT "businesses_stay_seasons_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "payload"."businesses"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END $$;
  CREATE INDEX IF NOT EXISTS "businesses_stay_seasons_order_idx" ON "payload"."businesses_stay_seasons" USING btree ("_order");
  CREATE INDEX IF NOT EXISTS "businesses_stay_seasons_parent_id_idx" ON "payload"."businesses_stay_seasons" USING btree ("_parent_id");
  ALTER TABLE "payload"."businesses_stay_seasons" ENABLE ROW LEVEL SECURITY;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE IF EXISTS "payload"."businesses_stay_seasons" CASCADE;
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "stay_weekend_price";
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "stay_cleaning_fee";
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "stay_cleaning_nights";`)
}
