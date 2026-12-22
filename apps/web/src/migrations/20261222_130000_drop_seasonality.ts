import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Drops seasonality, the year-round / summer / winter tick boxes (22 December
 * 2026). Hand-written.
 *
 * Nothing on the site read it, no listing held a value, and a pool, a historic
 * site or an activity states its season in its visit details. A select that
 * takes several values is its own table, so the table goes, then its enum
 * type. `down` puts both back, empty.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DROP TABLE IF EXISTS "payload"."businesses_seasonality" CASCADE;
  DROP TYPE IF EXISTS "payload"."enum_businesses_seasonality";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DO $$ BEGIN
    CREATE TYPE "payload"."enum_businesses_seasonality" AS ENUM('year-round', 'summer', 'winter');
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE TABLE IF NOT EXISTS "payload"."businesses_seasonality" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "payload"."enum_businesses_seasonality",
  	"id" serial PRIMARY KEY NOT NULL
  );
  DO $$ BEGIN
    ALTER TABLE "payload"."businesses_seasonality" ADD CONSTRAINT "businesses_seasonality_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "payload"."businesses"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE INDEX IF NOT EXISTS "businesses_seasonality_order_idx" ON "payload"."businesses_seasonality" USING btree ("order");
  CREATE INDEX IF NOT EXISTS "businesses_seasonality_parent_idx" ON "payload"."businesses_seasonality" USING btree ("parent_id");`)
}
