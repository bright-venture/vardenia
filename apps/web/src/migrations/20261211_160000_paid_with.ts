import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Paid on the form of (11 December 2026): a location a magazine form made on
 * its first publish (hooks/splitFormBranches) links to the form listing that
 * paid for it, so staff see that form's reference, owner and payments.
 *
 * Additive only: one empty column, its foreign key (set to empty if the form
 * listing is deleted) and an index. No existing row changes.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   SET LOCAL lock_timeout = '5s';
   ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "paid_with_id" integer;
   DO $$ BEGIN
     ALTER TABLE "payload"."businesses" ADD CONSTRAINT "businesses_paid_with_id_businesses_id_fk"
       FOREIGN KEY ("paid_with_id") REFERENCES "payload"."businesses"("id") ON DELETE set null ON UPDATE no action;
   EXCEPTION WHEN duplicate_object THEN null;
   END $$;
   CREATE INDEX IF NOT EXISTS "businesses_paid_with_idx" ON "payload"."businesses" USING btree ("paid_with_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   SET LOCAL lock_timeout = '5s';
   DROP INDEX IF EXISTS "payload"."businesses_paid_with_idx";
   ALTER TABLE "payload"."businesses" DROP CONSTRAINT IF EXISTS "businesses_paid_with_id_businesses_id_fk";
   ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "paid_with_id";`)
}
