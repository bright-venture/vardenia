import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Articles stop keeping old versions (15 December 2026), as listings did on
 * 17 November.
 *
 * - Drops the `_articles_v*` tables: every save of an article kept a full copy
 *   there (up to 50 per article, with translations and links), and nothing
 *   read them.
 * - `_status` stays, as an ordinary column of `articles` with the same enum
 *   and index; an article without one becomes a draft (hidden) first, so the
 *   NOT NULL below cannot fail on it.
 * - The other NOT NULLs are what the fields always required (slug, kind, hero
 *   image, title). Drafts let the database hold a half-filled article; without
 *   drafts Payload enforces them in the schema too.
 *
 * # Safe on production
 *
 * Nothing here changes an article's own data. Before anything is dropped, the
 * check below stops the whole migration if production holds something that
 * would be lost or refused: a published article with an unpublished edit
 * waiting in the version tables (dropping them would lose that edit), or an
 * empty value in a column about to become NOT NULL. Migrations run in one
 * transaction (@payloadcms/drizzle migrate), so a stop changes nothing at all,
 * the deploy fails, and the message says which articles to look at.
 *
 * Deploy the code that no longer reads the tables first (or in the same
 * release): until the new code is live, the old code still reads them.
 *
 * Idempotent: every step tolerates already having run.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';

  DO $$
  DECLARE
    pending text;
    empty text;
  BEGIN
    IF to_regclass('payload._articles_v') IS NOT NULL THEN
      SELECT string_agg(a.id::text, ', ') INTO pending
      FROM "payload"."articles" a
      JOIN "payload"."_articles_v" v ON v.parent_id = a.id AND v.latest
      WHERE a._status = 'published' AND v.version__status = 'draft';
      IF pending IS NOT NULL THEN
        RAISE EXCEPTION 'Not dropping article versions: articles % have unpublished edits. Publish or discard them in the admin first.', pending;
      END IF;
    END IF;

    SELECT string_agg(id::text, ', ') INTO empty FROM (
      SELECT id FROM "payload"."articles"
      WHERE slug IS NULL OR hero_image_id IS NULL OR kind IS NULL
      UNION
      SELECT _parent_id FROM "payload"."articles_locales" WHERE title IS NULL
    ) AS gaps;
    IF empty IS NOT NULL THEN
      RAISE EXCEPTION 'Not dropping article versions: articles % have an empty required field (title, slug, photo or kind). Fill them in the admin first.', empty;
    END IF;
  END $$;

  UPDATE "payload"."articles" SET "_status" = 'draft' WHERE "_status" IS NULL;

  DROP TABLE IF EXISTS "payload"."_articles_v_rels" CASCADE;
  DROP TABLE IF EXISTS "payload"."_articles_v_locales" CASCADE;
  DROP TABLE IF EXISTS "payload"."_articles_v" CASCADE;

  ALTER TABLE "payload"."articles" ALTER COLUMN "slug" SET NOT NULL;
  ALTER TABLE "payload"."articles" ALTER COLUMN "kind" SET NOT NULL;
  ALTER TABLE "payload"."articles" ALTER COLUMN "hero_image_id" SET NOT NULL;
  ALTER TABLE "payload"."articles" ALTER COLUMN "_status" SET NOT NULL;
  ALTER TABLE "payload"."articles_locales" ALTER COLUMN "title" SET NOT NULL;

  DROP TYPE IF EXISTS "payload"."enum__articles_v_version_kind";
  DROP TYPE IF EXISTS "payload"."enum__articles_v_version_category";
  DROP TYPE IF EXISTS "payload"."enum__articles_v_version_governorate";
  DROP TYPE IF EXISTS "payload"."enum__articles_v_version_status";
  DROP TYPE IF EXISTS "payload"."enum__articles_v_published_locale";`)
}

/** Recreates the version tables empty: the dropped copies cannot come back. */
export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';

  ALTER TABLE "payload"."articles_locales" ALTER COLUMN "title" DROP NOT NULL;
  ALTER TABLE "payload"."articles" ALTER COLUMN "_status" DROP NOT NULL;
  ALTER TABLE "payload"."articles" ALTER COLUMN "hero_image_id" DROP NOT NULL;
  ALTER TABLE "payload"."articles" ALTER COLUMN "kind" DROP NOT NULL;
  ALTER TABLE "payload"."articles" ALTER COLUMN "slug" DROP NOT NULL;

  DO $$ BEGIN
    CREATE TYPE "payload"."enum__articles_v_version_kind" AS ENUM('feature', 'guide', 'interview', 'itinerary', 'news', 'sponsored');
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN
    CREATE TYPE "payload"."enum__articles_v_version_category" AS ENUM('hospitality', 'food-and-beverage', 'tourism', 'weddings', 'lifestyle', 'transportation', 'services', 'other');
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN
    CREATE TYPE "payload"."enum__articles_v_version_governorate" AS ENUM('beirut', 'matn', 'keserwan', 'north-lebanon', 'chouf', 'beqaa', 'south-lebanon');
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN
    CREATE TYPE "payload"."enum__articles_v_version_status" AS ENUM('draft', 'published');
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN
    CREATE TYPE "payload"."enum__articles_v_published_locale" AS ENUM('en', 'ar', 'fr', 'es', 'pt', 'ru', 'zh', 'hi', 'bn', 'ur');
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;

  CREATE TABLE IF NOT EXISTS "payload"."_articles_v" (
    "id" serial PRIMARY KEY NOT NULL,
    "parent_id" integer,
    "version_slug" varchar,
    "version_kind" "payload"."enum__articles_v_version_kind" DEFAULT 'feature',
    "version_sponsored_by_id" integer,
    "version_hero_image_id" integer,
    "version_category" "payload"."enum__articles_v_version_category",
    "version_governorate" "payload"."enum__articles_v_version_governorate",
    "version_author_id" integer,
    "version_published_at" timestamp(3) with time zone,
    "version_print_issue_id" integer,
    "version_print_page_from" numeric,
    "version_print_page_to" numeric,
    "version_seo_image_id" integer,
    "version_seo_no_index" boolean DEFAULT false,
    "version_updated_at" timestamp(3) with time zone,
    "version_created_at" timestamp(3) with time zone,
    "version__status" "payload"."enum__articles_v_version_status" DEFAULT 'draft',
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "snapshot" boolean,
    "published_locale" "payload"."enum__articles_v_published_locale",
    "latest" boolean
  );

  CREATE TABLE IF NOT EXISTS "payload"."_articles_v_locales" (
    "version_title" varchar,
    "version_excerpt" varchar,
    "version_body" jsonb,
    "version_seo_title" varchar,
    "version_seo_description" varchar,
    "id" serial PRIMARY KEY NOT NULL,
    "_locale" "payload"."_locales" NOT NULL,
    "_parent_id" integer NOT NULL
  );

  CREATE TABLE IF NOT EXISTS "payload"."_articles_v_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "businesses_id" integer
  );

  DO $$ BEGIN
    ALTER TABLE "payload"."_articles_v" ADD CONSTRAINT "_articles_v_parent_id_articles_id_fk" FOREIGN KEY ("parent_id") REFERENCES "payload"."articles"("id") ON DELETE set null ON UPDATE no action;
    ALTER TABLE "payload"."_articles_v" ADD CONSTRAINT "_articles_v_version_sponsored_by_id_businesses_id_fk" FOREIGN KEY ("version_sponsored_by_id") REFERENCES "payload"."businesses"("id") ON DELETE set null ON UPDATE no action;
    ALTER TABLE "payload"."_articles_v" ADD CONSTRAINT "_articles_v_version_hero_image_id_media_id_fk" FOREIGN KEY ("version_hero_image_id") REFERENCES "payload"."media"("id") ON DELETE set null ON UPDATE no action;
    ALTER TABLE "payload"."_articles_v" ADD CONSTRAINT "_articles_v_version_author_id_users_id_fk" FOREIGN KEY ("version_author_id") REFERENCES "payload"."users"("id") ON DELETE set null ON UPDATE no action;
    ALTER TABLE "payload"."_articles_v" ADD CONSTRAINT "_articles_v_version_print_issue_id_issues_id_fk" FOREIGN KEY ("version_print_issue_id") REFERENCES "payload"."issues"("id") ON DELETE set null ON UPDATE no action;
    ALTER TABLE "payload"."_articles_v" ADD CONSTRAINT "_articles_v_version_seo_image_id_media_id_fk" FOREIGN KEY ("version_seo_image_id") REFERENCES "payload"."media"("id") ON DELETE set null ON UPDATE no action;
    ALTER TABLE "payload"."_articles_v_locales" ADD CONSTRAINT "_articles_v_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "payload"."_articles_v"("id") ON DELETE cascade ON UPDATE no action;
    ALTER TABLE "payload"."_articles_v_rels" ADD CONSTRAINT "_articles_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "payload"."_articles_v"("id") ON DELETE cascade ON UPDATE no action;
    ALTER TABLE "payload"."_articles_v_rels" ADD CONSTRAINT "_articles_v_rels_businesses_fk" FOREIGN KEY ("businesses_id") REFERENCES "payload"."businesses"("id") ON DELETE cascade ON UPDATE no action;
  EXCEPTION WHEN duplicate_object THEN NULL; END $$;

  CREATE INDEX IF NOT EXISTS "_articles_v_parent_idx" ON "payload"."_articles_v" USING btree ("parent_id");
  CREATE INDEX IF NOT EXISTS "_articles_v_version_version_slug_idx" ON "payload"."_articles_v" USING btree ("version_slug");
  CREATE INDEX IF NOT EXISTS "_articles_v_version_version_sponsored_by_idx" ON "payload"."_articles_v" USING btree ("version_sponsored_by_id");
  CREATE INDEX IF NOT EXISTS "_articles_v_version_version_hero_image_idx" ON "payload"."_articles_v" USING btree ("version_hero_image_id");
  CREATE INDEX IF NOT EXISTS "_articles_v_version_version_author_idx" ON "payload"."_articles_v" USING btree ("version_author_id");
  CREATE INDEX IF NOT EXISTS "_articles_v_version_version_published_at_idx" ON "payload"."_articles_v" USING btree ("version_published_at");
  CREATE INDEX IF NOT EXISTS "_articles_v_version_print_version_print_issue_idx" ON "payload"."_articles_v" USING btree ("version_print_issue_id");
  CREATE INDEX IF NOT EXISTS "_articles_v_version_seo_version_seo_image_idx" ON "payload"."_articles_v" USING btree ("version_seo_image_id");
  CREATE INDEX IF NOT EXISTS "_articles_v_version_version_updated_at_idx" ON "payload"."_articles_v" USING btree ("version_updated_at");
  CREATE INDEX IF NOT EXISTS "_articles_v_version_version_created_at_idx" ON "payload"."_articles_v" USING btree ("version_created_at");
  CREATE INDEX IF NOT EXISTS "_articles_v_version_version__status_idx" ON "payload"."_articles_v" USING btree ("version__status");
  CREATE INDEX IF NOT EXISTS "_articles_v_created_at_idx" ON "payload"."_articles_v" USING btree ("created_at");
  CREATE INDEX IF NOT EXISTS "_articles_v_updated_at_idx" ON "payload"."_articles_v" USING btree ("updated_at");
  CREATE INDEX IF NOT EXISTS "_articles_v_snapshot_idx" ON "payload"."_articles_v" USING btree ("snapshot");
  CREATE INDEX IF NOT EXISTS "_articles_v_published_locale_idx" ON "payload"."_articles_v" USING btree ("published_locale");
  CREATE INDEX IF NOT EXISTS "_articles_v_latest_idx" ON "payload"."_articles_v" USING btree ("latest");
  CREATE UNIQUE INDEX IF NOT EXISTS "_articles_v_locales_locale_parent_id_unique" ON "payload"."_articles_v_locales" USING btree ("_locale", "_parent_id");
  CREATE INDEX IF NOT EXISTS "_articles_v_rels_order_idx" ON "payload"."_articles_v_rels" USING btree ("order");
  CREATE INDEX IF NOT EXISTS "_articles_v_rels_parent_idx" ON "payload"."_articles_v_rels" USING btree ("parent_id");
  CREATE INDEX IF NOT EXISTS "_articles_v_rels_path_idx" ON "payload"."_articles_v_rels" USING btree ("path");
  CREATE INDEX IF NOT EXISTS "_articles_v_rels_businesses_id_idx" ON "payload"."_articles_v_rels" USING btree ("businesses_id");

  ALTER TABLE "payload"."_articles_v" ENABLE ROW LEVEL SECURITY;
  ALTER TABLE "payload"."_articles_v_locales" ENABLE ROW LEVEL SECURITY;
  ALTER TABLE "payload"."_articles_v_rels" ENABLE ROW LEVEL SECURITY;`)
}
