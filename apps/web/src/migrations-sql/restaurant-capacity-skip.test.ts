import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations/index'

/**
 * Restaurant booking (4 December 2026, plan Task 4): a restaurant has no
 * capacity, the owner decides. Migration 20261205_100000_restaurant_booking
 * replaces "payload".enforce_booking_capacity() with the seating trigger
 * (seating-capacity-trigger.sql, installed by 20261121_134843_core_backend)
 * plus one early RETURN NEW for a restaurant, adds the restaurant booking
 * columns, and lets a seating area have no number of tables.
 *
 * The SQL file stays untouched: core-backend-migration.test.ts requires that
 * migration to carry it verbatim. Here, `down` must carry its function
 * verbatim, and `up` must equal it once the restaurant block is cut out, so no
 * hotel, guest-house or legacy path can have drifted.
 */
const TRIGGER = readFileSync(new URL('./seating-capacity-trigger.sql', import.meta.url), 'utf8')
const FUNCTION = TRIGGER.slice(
  TRIGGER.indexOf('CREATE OR REPLACE FUNCTION'),
  TRIGGER.indexOf('$$ LANGUAGE plpgsql;') + '$$ LANGUAGE plpgsql;'.length,
)

const source = readFileSync(
  new URL('../migrations/20261205_100000_restaurant_booking.ts', import.meta.url),
  'utf8',
)
const [up = '', down = ''] = source.split('export async function down')
const sqlOf = (part: string) => part.slice(part.indexOf('sql`')).replace(/--.*$/gm, '')

/** The restaurant early return, as one block (comment included). */
const RESTAURANT_BLOCK =
  /\n {2}-- Restaurant booking \(4 December 2026\)[\s\S]*?THEN\n {4}RETURN NEW;\n {2}END IF;\n/

describe('migration 20261205_100000_restaurant_booking', () => {
  it('is registered right after the photos-later migration', () => {
    const names = migrations.map((m) => m.name)
    const at = names.indexOf('20261205_100000_restaurant_booking')
    expect(at).toBeGreaterThan(-1)
    expect(names[at - 1]).toBe('20261204_100000_photos_later')
    expect(names[at + 1]).toBe('20261208_100000_remove_auto_confirm')
  })

  it('sets the lock timeout before any change, both ways', () => {
    for (const part of [up, down]) {
      const text = sqlOf(part)
      expect(text.indexOf("SET LOCAL lock_timeout = '5s'")).toBeGreaterThan(-1)
      expect(text.indexOf("SET LOCAL lock_timeout = '5s'")).toBeLessThan(
        text.search(/ALTER|CREATE|DROP|UPDATE|DO \$\$/),
      )
    }
  })

  describe('the capacity trigger', () => {
    it('sanity: the function was found in the SQL file', () => {
      expect(
        FUNCTION.startsWith('CREATE OR REPLACE FUNCTION "payload".enforce_booking_capacity()'),
      ).toBe(true)
      expect(FUNCTION.endsWith('$$ LANGUAGE plpgsql;')).toBe(true)
    })

    it('up returns early for a restaurant that is not a getaway', () => {
      const block = up.match(RESTAURANT_BLOCK)?.[0] ?? ''
      expect(block).toMatch(
        /IF EXISTS \(\s*SELECT 1 FROM "payload"\."businesses_subcategories" r\s+WHERE r\.parent_id = NEW\.business_id\s+AND r\.value::text = 'restaurants'\s*\) AND NOT EXISTS \(\s*SELECT 1 FROM "payload"\."businesses_subcategories" w\s+WHERE w\.parent_id = NEW\.business_id\s+AND w\.value::text = 'getaways'\s*\) THEN\s+RETURN NEW;\s+END IF;/,
      )
    })

    it('up is the old function plus only the restaurant block', () => {
      expect(up.match(new RegExp(RESTAURANT_BLOCK.source, 'g'))?.length).toBe(1)
      expect(up.replace(RESTAURANT_BLOCK, '')).toContain(FUNCTION)
    })

    it('the restaurant block sits after the status and room returns, before the lock', () => {
      const at = up.search(RESTAURANT_BLOCK)
      expect(at).toBeGreaterThan(up.indexOf("IF NEW.status NOT IN ('pending', 'confirmed') THEN"))
      expect(at).toBeGreaterThan(up.indexOf('IF COALESCE(NEW.room_count, 0) > 0 THEN'))
      expect(at).toBeLessThan(up.indexOf('PERFORM pg_advisory_xact_lock('))
      // So a null number of tables never reaches the area branch.
      expect(at).toBeLessThan(up.indexOf('floor(min(s.tables))'))
    })

    it('keeps every non-restaurant path of the old function', () => {
      for (const path of [
        "pg_advisory_xact_lock(hashtext('vardenia.booking:' || NEW.business_id::text))",
        'COALESCE(b.booking_capacity, 1)',
        "AND g.value::text = 'getaways'",
        '(NOT has_areas OR x.area IS NULL)',
        'floor(min(s.tables))::integer',
        "'This seating area is not offered here.'",
        'AND x.area = NEW.area',
        "'This place is fully booked at that time.'",
      ]) {
        expect(up).toContain(path)
      }
    })

    it('down restores the previous function verbatim, without the restaurant block', () => {
      expect(down).toContain(FUNCTION)
      expect(down).not.toMatch(RESTAURANT_BLOCK)
      expect(down).not.toContain("'restaurants'")
    })

    it('leaves the trigger itself alone (it already calls the function)', () => {
      expect(sqlOf(up)).not.toMatch(/DROP TRIGGER|CREATE TRIGGER/)
      expect(sqlOf(down)).not.toMatch(/DROP TRIGGER|CREATE TRIGGER/)
    })
  })

  describe('the columns', () => {
    /*
     * Named as Payload names them: the `booking` group's
     * cancellationNoticeHours and durationMode (fields/bookingRules), and the
     * Bookings fields durationMode and availabilityToday that Tasks 5 and 8
     * add. A Payload `number` is `numeric`, as every other booking rule; each
     * select gets its own enum named after its table.
     */
    it('adds them, guarded so a pushed dev database is fine', () => {
      const text = sqlOf(up)
      for (const [type, table] of [
        ['enum_businesses_booking_duration_mode', 'businesses'],
        ['enum_bookings_duration_mode', 'bookings'],
      ]) {
        expect(text).toContain(`WHERE t.typname = '${type}' AND n.nspname = 'payload'`)
        expect(text).toContain(`CREATE TYPE "payload"."${type}" AS ENUM('2h', 'open');`)
        expect(text).toContain(`ALTER TABLE "payload"."${table}" ADD COLUMN IF NOT EXISTS`)
      }
      expect(text).toContain(
        'ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "booking_cancellation_notice_hours" numeric;',
      )
      expect(text).toContain(
        'ALTER TABLE "payload"."businesses" ADD COLUMN IF NOT EXISTS "booking_duration_mode" "payload"."enum_businesses_booking_duration_mode";',
      )
      expect(text).toContain(
        'ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "duration_mode" "payload"."enum_bookings_duration_mode";',
      )
      expect(text).toContain(
        'ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "availability_today" varchar;',
      )
      // Every ADD COLUMN is guarded.
      expect(text.match(/ADD COLUMN(?! IF NOT EXISTS)/g)).toBeNull()
    })

    it('keeps the tables column, but lets it be empty', () => {
      const text = sqlOf(up)
      expect(text).toContain(
        'ALTER TABLE "payload"."businesses_seating_areas" ALTER COLUMN "tables" DROP NOT NULL;',
      )
      expect(text).not.toMatch(/DROP COLUMN[^;]*"tables"/)
    })

    it('down removes the columns and types, and fills empty tables before requiring them again', () => {
      const text = sqlOf(down)
      for (const column of [
        '"businesses" DROP COLUMN IF EXISTS "booking_cancellation_notice_hours"',
        '"businesses" DROP COLUMN IF EXISTS "booking_duration_mode"',
        '"bookings" DROP COLUMN IF EXISTS "duration_mode"',
        '"bookings" DROP COLUMN IF EXISTS "availability_today"',
      ]) {
        expect(text).toContain(`ALTER TABLE "payload".${column};`)
      }
      for (const type of ['enum_businesses_booking_duration_mode', 'enum_bookings_duration_mode']) {
        expect(text).toContain(`DROP TYPE IF EXISTS "payload"."${type}";`)
        expect(text.indexOf(`DROP TYPE IF EXISTS "payload"."${type}"`)).toBeGreaterThan(
          text.lastIndexOf('DROP COLUMN'),
        )
      }
      const fill = text.indexOf(
        'UPDATE "payload"."businesses_seating_areas" SET "tables" = 1 WHERE "tables" IS NULL;',
      )
      expect(fill).toBeGreaterThan(-1)
      expect(
        text.indexOf(
          'ALTER TABLE "payload"."businesses_seating_areas" ALTER COLUMN "tables" SET NOT NULL;',
        ),
      ).toBeGreaterThan(fill)
    })
  })
})
