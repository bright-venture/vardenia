import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * The website's own location, apart from the magazine's (18 December 2026,
 * core website-location).
 *
 * - `businesses.region`: one of Lebanon's nine governorates (enum).
 * - `businesses.town`, `town_ar`, `town_slug`: the town guests filter by, as
 *   Google names it, in English and Arabic, and its filter value.
 * - Every existing listing starts from its magazine region and city: Matn and
 *   Chouf are Mount Lebanon, Keserwan (Jbeil too) is Keserwan-Jbeil, Akkar is
 *   Akkar, Baalbek and Hermel are Baalbek-Hermel; the town is the magazine
 *   city's own name. A listing already pinned on Google is read again by
 *   scripts/website-location-from-google.ts.
 * - `businesses.governorate` (the magazine region) may now be empty: a branch
 *   or a website-only listing has no magazine place. Magazine listings still
 *   need it (collection validation). Its values are not touched.
 *
 * Additive and idempotent. `down` drops the new columns and puts NOT NULL back
 * on the magazine region, filling any empty one from the website region first.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  DO $$ BEGIN
    CREATE TYPE "payload"."enum_businesses_region" AS ENUM('beirut', 'mount-lebanon', 'keserwan-jbeil', 'north-lebanon', 'akkar', 'beqaa', 'baalbek-hermel', 'south-lebanon', 'nabatieh');
  EXCEPTION WHEN duplicate_object THEN null;
  END $$;
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "region" "payload"."enum_businesses_region";
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "town" varchar;
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "town_ar" varchar;
  ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "town_slug" varchar;
  CREATE INDEX IF NOT EXISTS "businesses_region_idx" ON "payload"."businesses" USING btree ("region");
  CREATE INDEX IF NOT EXISTS "businesses_town_slug_idx" ON "payload"."businesses" USING btree ("town_slug");
  ALTER TABLE "payload"."businesses" ALTER COLUMN "governorate" DROP NOT NULL;

  UPDATE "payload"."businesses" SET "region" = (CASE
      WHEN "city"::text = 'akkar' THEN 'akkar'
      WHEN "city"::text IN ('baalbek', 'hermel') THEN 'baalbek-hermel'
      WHEN "governorate"::text IN ('matn', 'chouf') THEN 'mount-lebanon'
      WHEN "governorate"::text = 'keserwan' THEN 'keserwan-jbeil'
      ELSE "governorate"::text
    END)::"payload"."enum_businesses_region"
  WHERE "region" IS NULL AND "governorate" IS NOT NULL;

  UPDATE "payload"."businesses" b SET "town" = c.en, "town_ar" = c.ar, "town_slug" = c.slug
  FROM (VALUES
    ('beirut', 'Beirut', 'بيروت'),
    ('dbayeh', 'Dbayeh', 'ضبية'),
    ('broummana', 'Broummana', 'برمانا'),
    ('bikfaya', 'Bikfaya', 'بكفيا'),
    ('baabda', 'Baabda', 'بعبدا'),
    ('hammana', 'Hammana', 'حمانا'),
    ('aley', 'Aley', 'عاليه'),
    ('bassour', 'Bassour', 'بسور'),
    ('jounieh', 'Jounieh', 'جونية'),
    ('harissa', 'Harissa', 'حريصا'),
    ('kaslik', 'Kaslik', 'الكسليك'),
    ('ghazir', 'Ghazir', 'غزير'),
    ('tabarja', 'Tabarja', 'طبرجا'),
    ('faqra-faraya', 'Faqra / Faraya', 'فقرا / فاريا'),
    ('jbeil', 'Jbeil', 'جبيل'),
    ('batroun', 'Batroun', 'البترون'),
    ('chekka', 'Chekka', 'شكا'),
    ('koura', 'Koura', 'الكورة'),
    ('tripoli', 'Tripoli', 'طرابلس'),
    ('zgharta', 'Zgharta', 'زغرتا'),
    ('bsharri', 'Bcharre', 'بشري'),
    ('akkar', 'Akkar', 'عكار'),
    ('deir-el-qamar', 'Deir el Qamar', 'دير القمر'),
    ('beiteddine', 'Beiteddine', 'بيت الدين'),
    ('baakline', 'Baakline', 'بعقلين'),
    ('moukhtara', 'Moukhtara', 'المختارة'),
    ('barouk', 'Barouk', 'الباروك'),
    ('jiyeh', 'Jiyeh', 'الجية'),
    ('damour', 'Damour', 'الدامور'),
    ('zahle', 'Zahle', 'زحلة'),
    ('baalbek', 'Baalbek', 'بعلبك'),
    ('western-beqaa', 'West Bekaa', 'البقاع الغربي'),
    ('hermel', 'Hermel', 'الهرمل'),
    ('chtoura', 'Chtoura', 'شتورة'),
    ('saghbine', 'Saghbine', 'صغبين'),
    ('masnaa', 'Masnaa', 'المصنع'),
    ('sidon', 'Saida', 'صيدا'),
    ('tyre', 'Sour', 'صور'),
    ('jezzine', 'Jezzine', 'جزين')
  ) AS c(slug, en, ar)
  WHERE b."city"::text = c.slug AND b."town" IS NULL;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  UPDATE "payload"."businesses" SET "governorate" = (CASE "region"::text
      WHEN 'mount-lebanon' THEN 'matn'
      WHEN 'keserwan-jbeil' THEN 'keserwan'
      WHEN 'akkar' THEN 'north-lebanon'
      WHEN 'baalbek-hermel' THEN 'beqaa'
      WHEN 'nabatieh' THEN 'south-lebanon'
      ELSE coalesce("region"::text, 'beirut')
    END)::"payload"."enum_businesses_governorate"
  WHERE "governorate" IS NULL;
  ALTER TABLE "payload"."businesses" ALTER COLUMN "governorate" SET NOT NULL;
  DROP INDEX IF EXISTS "payload"."businesses_town_slug_idx";
  DROP INDEX IF EXISTS "payload"."businesses_region_idx";
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "town_slug";
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "town_ar";
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "town";
  ALTER TABLE "payload"."businesses" DROP COLUMN IF EXISTS "region";
  DROP TYPE IF EXISTS "payload"."enum_businesses_region";`)
}
