import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Row level security on for every table in `payload`, again (16 December 2026).
 *
 * The same loop as 20260928_090000_restore_row_level_security. Supabase's
 * advisor on the dev database found 5 tables made since then without it:
 * `brands_former_slugs`, `editions`, `settings`, `settings_hidden_pages` and
 * `receipts_reading_concerns`. Their own migrations created them without the
 * line the newer ones carry. A table added from now on still needs its own
 * `ENABLE ROW LEVEL SECURITY` in the migration that creates it.
 *
 * Nothing could read them from outside: the public roles of Supabase's Data
 * API have no access to the `payload` schema at all. This keeps every table the
 * same, so that stays true if that ever changes.
 *
 * Safe for the same reasons as before: the connection role `postgres` owns
 * every table and has `rolbypassrls`, and no table sets FORCE, so Payload's
 * own queries do not see it. Enabling it where it is already on does nothing,
 * so the loop also covers whatever the live database is missing.
 *
 * No policies: there is no Supabase Auth here, and RLS with no policy denies
 * every other role.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
    SET LOCAL lock_timeout = '5s';
    DO $$
    DECLARE t record;
    BEGIN
      FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'payload' LOOP
        EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', 'payload', t.tablename);
      END LOOP;
    END $$;
  `)
}

/**
 * Nothing, as for 20260928_090000: switching security off on the live
 * database is not something a rollback should do.
 */
export async function down(_args: MigrateDownArgs): Promise<void> {}
