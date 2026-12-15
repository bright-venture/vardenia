import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Several kinds of ticket per festival edition (15 December 2026): General
 * admission, VIP, Full pass... each with its price in US dollars, for
 * information only (visitors buy through the ticket link). Replaces the one
 * "Tickets from" price each edition had.
 *
 * An edition that already had a price keeps it, as one ticket named
 * "Tickets", before the old column goes. Additive otherwise; nothing else
 * changes.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  CREATE TABLE IF NOT EXISTS "payload"."businesses_visit_festival_dates_tickets" (
  	"_order" integer NOT NULL,
  	"_parent_id" varchar NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"price" numeric NOT NULL
  );
  DO $$ BEGIN
    ALTER TABLE "payload"."businesses_visit_festival_dates_tickets" ADD CONSTRAINT "businesses_visit_festival_dates_tickets_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "payload"."businesses_visit_festival_dates"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;
  CREATE INDEX IF NOT EXISTS "businesses_visit_festival_dates_tickets_order_idx" ON "payload"."businesses_visit_festival_dates_tickets" USING btree ("_order");
  CREATE INDEX IF NOT EXISTS "businesses_visit_festival_dates_tickets_parent_id_idx" ON "payload"."businesses_visit_festival_dates_tickets" USING btree ("_parent_id");
  ALTER TABLE "payload"."businesses_visit_festival_dates_tickets" ENABLE ROW LEVEL SECURITY;
  DO $$ BEGIN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'payload'
        AND table_name = 'businesses_visit_festival_dates'
        AND column_name = 'ticket_price'
    ) THEN
      INSERT INTO "payload"."businesses_visit_festival_dates_tickets" ("_order", "_parent_id", "id", "name", "price")
      SELECT 1, d."id", substr(md5(d."id" || '-tickets'), 1, 24), 'Tickets', d."ticket_price"
      FROM "payload"."businesses_visit_festival_dates" d
      WHERE d."ticket_price" IS NOT NULL AND d."ticket_price" > 0
      ON CONFLICT ("id") DO NOTHING;
    END IF;
  END $$;
  ALTER TABLE "payload"."businesses_visit_festival_dates" DROP COLUMN IF EXISTS "ticket_price";`)
}

/** Back to one price per edition: the cheapest ticket of each. */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."businesses_visit_festival_dates" ADD COLUMN IF NOT EXISTS "ticket_price" numeric;
  UPDATE "payload"."businesses_visit_festival_dates" d
  SET "ticket_price" = t."price"
  FROM (
    SELECT "_parent_id", min("price") AS "price"
    FROM "payload"."businesses_visit_festival_dates_tickets"
    GROUP BY "_parent_id"
  ) t
  WHERE t."_parent_id" = d."id";
  DROP TABLE IF EXISTS "payload"."businesses_visit_festival_dates_tickets" CASCADE;`)
}
