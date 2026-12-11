import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Brands and branches (brands and branches PRD, 11 December 2026).
 * Hand-written to match what the dev schema push made. Applied on the next
 * production deploy (scripts/deploy-migrate.sh).
 *
 *  - `businesses.branch_of_id`: the restaurant a partner's branch was added
 *    from (Businesses "Branch of"), with its index and foreign key.
 *  - `settings.branch_add_ons_*`: free branches per owner per brand (default
 *    2) and the extra branch price (empty: owners are told to contact the team).
 *  - `brands_former_slugs`: addresses of brands merged into another, so old
 *    links forward (lib/brand-merge).
 *
 * Only additions; `IF NOT EXISTS` keeps it safe on a database the push
 * already changed.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "branch_of_id" integer;
   DO $$ BEGIN
     ALTER TABLE "payload"."businesses" ADD CONSTRAINT "businesses_branch_of_id_businesses_id_fk"
       FOREIGN KEY ("branch_of_id") REFERENCES "payload"."businesses"("id") ON DELETE set null ON UPDATE no action;
   EXCEPTION WHEN duplicate_object THEN null;
   END $$;
   CREATE INDEX IF NOT EXISTS "businesses_branch_of_idx" ON "payload"."businesses" USING btree ("branch_of_id");

   ALTER TABLE "payload"."settings" ADD COLUMN IF NOT EXISTS "branch_add_ons_free_branches" numeric DEFAULT 2;
   ALTER TABLE "payload"."settings" ADD COLUMN IF NOT EXISTS "branch_add_ons_extra_branch_price" numeric;

   CREATE TABLE IF NOT EXISTS "payload"."brands_former_slugs" (
     "_order" integer NOT NULL,
     "_parent_id" integer NOT NULL,
     "id" varchar PRIMARY KEY NOT NULL,
     "slug" varchar
   );
   DO $$ BEGIN
     ALTER TABLE "payload"."brands_former_slugs" ADD CONSTRAINT "brands_former_slugs_parent_id_fk"
       FOREIGN KEY ("_parent_id") REFERENCES "payload"."brands"("id") ON DELETE cascade ON UPDATE no action;
   EXCEPTION WHEN duplicate_object THEN null;
   END $$;
   CREATE INDEX IF NOT EXISTS "brands_former_slugs_order_idx" ON "payload"."brands_former_slugs" USING btree ("_order");
   CREATE INDEX IF NOT EXISTS "brands_former_slugs_parent_id_idx" ON "payload"."brands_former_slugs" USING btree ("_parent_id");
   CREATE INDEX IF NOT EXISTS "brands_former_slugs_slug_idx" ON "payload"."brands_former_slugs" USING btree ("slug");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE IF EXISTS "payload"."brands_former_slugs" CASCADE;
   ALTER TABLE "payload"."settings" DROP COLUMN IF EXISTS "branch_add_ons_extra_branch_price";
   ALTER TABLE "payload"."settings" DROP COLUMN IF EXISTS "branch_add_ons_free_branches";
   DROP INDEX IF EXISTS "payload"."businesses_branch_of_idx";
   ALTER TABLE "payload"."businesses" DROP CONSTRAINT IF EXISTS "businesses_branch_of_id_businesses_id_fk";
   ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "branch_of_id";`)
}
