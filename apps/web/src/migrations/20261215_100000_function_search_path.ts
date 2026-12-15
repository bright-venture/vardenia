import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Gives the five booking trigger functions a fixed `search_path` (the
 * Supabase security advisor's "function search path mutable" warning).
 *
 * Without one, a function resolves any name it does not spell out through the
 * caller's search path, so someone able to create objects in a schema earlier
 * on that path could shadow what it calls. `pg_catalog` first, then `payload`:
 * the built-ins (hashtext, generate_series, to_char) still resolve first, and
 * every table the functions touch is already written as "payload"."..." in
 * their bodies, so nothing resolves differently than before. Only the lookup
 * is pinned; no function body changes.
 *
 * Idempotent: setting the same value twice changes nothing. `down` removes it.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER FUNCTION "payload"."enforce_booking_capacity"() SET search_path = pg_catalog, payload;
  ALTER FUNCTION "payload"."enforce_customer_booking_limit"() SET search_path = pg_catalog, payload;
  ALTER FUNCTION "payload"."enforce_room_inventory_for"(integer) SET search_path = pg_catalog, payload;
  ALTER FUNCTION "payload"."enforce_room_inventory_line"() SET search_path = pg_catalog, payload;
  ALTER FUNCTION "payload"."enforce_room_inventory_booking"() SET search_path = pg_catalog, payload;`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  SET LOCAL lock_timeout = '5s';
  ALTER FUNCTION "payload"."enforce_booking_capacity"() RESET search_path;
  ALTER FUNCTION "payload"."enforce_customer_booking_limit"() RESET search_path;
  ALTER FUNCTION "payload"."enforce_room_inventory_for"(integer) RESET search_path;
  ALTER FUNCTION "payload"."enforce_room_inventory_line"() RESET search_path;
  ALTER FUNCTION "payload"."enforce_room_inventory_booking"() RESET search_path;`)
}
