import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Magazine places (1 December 2026): one Magazine Places form can reserve
 * several places, in one issue or several, all paid on the business's one
 * reference. Each place is a row of the new table `magazine_places` (issue,
 * block, number, layout, price, printed text and photo), with the unique
 * index on (issue, number) the businesses table has for its own number, and
 * row level security on like every table. The submission history gains the
 * step 'place_removed' (staff took one place off a form before accepting it).
 *
 * Additive only: no existing column, row or index is changed or removed.
 * Listings that hold a number in their own fields keep it, and the 2026 sample
 * listings (no number, linked to issues through their QR codes) are untouched.
 *
 * `down` drops the table and its types, and takes the step back off the
 * history enum (refused while a history line uses it).
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  CREATE TYPE "payload"."enum_magazine_places_governorate" AS ENUM('keserwan', 'north-lebanon', 'beirut', 'beqaa', 'south-lebanon', 'chouf', 'matn');
  CREATE TYPE "payload"."enum_magazine_places_city" AS ENUM('beirut', 'dbayeh', 'broummana', 'bikfaya', 'baabda', 'hammana', 'aley', 'bassour', 'jounieh', 'harissa', 'kaslik', 'ghazir', 'tabarja', 'faqra-faraya', 'jbeil', 'batroun', 'chekka', 'koura', 'tripoli', 'zgharta', 'bsharri', 'akkar', 'deir-el-qamar', 'beiteddine', 'baakline', 'moukhtara', 'barouk', 'jiyeh', 'damour', 'zahle', 'baalbek', 'western-beqaa', 'hermel', 'chtoura', 'saghbine', 'masnaa', 'sidon', 'tyre', 'jezzine');
  CREATE TYPE "payload"."enum_magazine_places_page_layout" AS ENUM('full-spread', 'full-page', 'half-page', 'three-third', 'quarter-page');
  ALTER TYPE "payload"."enum_businesses_submission_history_step" ADD VALUE IF NOT EXISTS 'place_removed';
  CREATE TABLE "payload"."magazine_places" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"label" varchar,
  	"business_id" integer NOT NULL,
  	"issue_id" integer NOT NULL,
  	"governorate" "payload"."enum_magazine_places_governorate" NOT NULL,
  	"city" "payload"."enum_magazine_places_city",
  	"listing_number" numeric,
  	"released_number" numeric,
  	"page_layout" "payload"."enum_magazine_places_page_layout" NOT NULL,
  	"page" varchar,
  	"price" numeric,
  	"downpayment_amount" numeric,
  	"position" numeric,
  	"description" varchar,
  	"photo_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD COLUMN "magazine_places_id" integer;
  ALTER TABLE "payload"."magazine_places" ADD CONSTRAINT "magazine_places_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "payload"."businesses"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."magazine_places" ADD CONSTRAINT "magazine_places_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "payload"."issues"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."magazine_places" ADD CONSTRAINT "magazine_places_photo_id_media_id_fk" FOREIGN KEY ("photo_id") REFERENCES "payload"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "magazine_places_business_idx" ON "payload"."magazine_places" USING btree ("business_id");
  CREATE INDEX "magazine_places_issue_idx" ON "payload"."magazine_places" USING btree ("issue_id");
  CREATE INDEX "magazine_places_listing_number_idx" ON "payload"."magazine_places" USING btree ("listing_number");
  CREATE INDEX "magazine_places_photo_idx" ON "payload"."magazine_places" USING btree ("photo_id");
  CREATE INDEX "magazine_places_updated_at_idx" ON "payload"."magazine_places" USING btree ("updated_at");
  CREATE INDEX "magazine_places_created_at_idx" ON "payload"."magazine_places" USING btree ("created_at");
  CREATE UNIQUE INDEX "issue_listingNumber_1_idx" ON "payload"."magazine_places" USING btree ("issue_id","listing_number");
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_magazine_places_fk" FOREIGN KEY ("magazine_places_id") REFERENCES "payload"."magazine_places"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_magazine_places_id_idx" ON "payload"."payload_locked_documents_rels" USING btree ("magazine_places_id");
  ALTER TABLE "payload"."magazine_places" ENABLE ROW LEVEL SECURITY;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER TABLE "payload"."magazine_places" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "payload"."magazine_places" CASCADE;
  ALTER TABLE "payload"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_magazine_places_fk";
  
  ALTER TABLE "payload"."businesses_submission_history" ALTER COLUMN "step" SET DATA TYPE text;
  DROP TYPE "payload"."enum_businesses_submission_history_step";
  CREATE TYPE "payload"."enum_businesses_submission_history_step" AS ENUM('incomplete', 'awaiting_downpayment', 'pending', 'rejected', 'approved', 'abandoned', 'accepted', 'paid', 'lapsed', 'expired', 'downpayment_received', 'balance_received', 'refund_sent', 'downpayment_waived', 'payment_undone', 'deadline_extended', 'email_resent');
  ALTER TABLE "payload"."businesses_submission_history" ALTER COLUMN "step" SET DATA TYPE "payload"."enum_businesses_submission_history_step" USING "step"::"payload"."enum_businesses_submission_history_step";
  DROP INDEX "payload"."payload_locked_documents_rels_magazine_places_id_idx";
  ALTER TABLE "payload"."payload_locked_documents_rels" DROP COLUMN "magazine_places_id";
  DROP TYPE "payload"."enum_magazine_places_governorate";
  DROP TYPE "payload"."enum_magazine_places_city";
  DROP TYPE "payload"."enum_magazine_places_page_layout";`)
}
