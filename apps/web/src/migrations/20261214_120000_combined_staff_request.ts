import { type MigrateDownArgs, type MigrateUpArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    ALTER TYPE "payload"."enum_staff_requests_role" ADD VALUE IF NOT EXISTS 'both';
    ALTER TABLE "payload"."staff_requests"
      ADD COLUMN IF NOT EXISTS "hostess_count" numeric,
      ADD COLUMN IF NOT EXISTS "waiter_count" numeric;
  `)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
    LOCK TABLE "payload"."staff_requests" IN ACCESS EXCLUSIVE MODE;
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM "payload"."staff_requests"
        WHERE "role"::text = 'both' OR "hostess_count" IS NOT NULL OR "waiter_count" IS NOT NULL) THEN
        RAISE EXCEPTION 'Staff requests use the combined form. Preserve their roles and headcounts before rolling back.';
      END IF;
    END $$;
    ALTER TABLE "payload"."staff_requests" ALTER COLUMN "role" TYPE text;
    DROP TYPE "payload"."enum_staff_requests_role";
    CREATE TYPE "payload"."enum_staff_requests_role" AS ENUM ('hostesses','waiters','wedding-planner');
    ALTER TABLE "payload"."staff_requests"
      ALTER COLUMN "role" TYPE "payload"."enum_staff_requests_role" USING "role"::"payload"."enum_staff_requests_role",
      DROP COLUMN "hostess_count", DROP COLUMN "waiter_count";
  `)
}
