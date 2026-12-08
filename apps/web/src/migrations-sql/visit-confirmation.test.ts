import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations/index'

/**
 * Visit confirmation (8 December 2026, plan Task 2): three bookings columns.
 * Bookings are not versioned, so `_bookings_v` is not touched.
 */
const source = readFileSync(
  new URL('../migrations/20261209_100000_visit_confirmation.ts', import.meta.url),
  'utf8',
)
const [up = '', down = ''] = source.split('export async function down')
const sqlOf = (part: string) => part.slice(part.indexOf('sql`')).replace(/--.*$/gm, '')

describe('migration 20261209_100000_visit_confirmation', () => {
  it('is registered last, right after website_payment_hours', () => {
    const names = migrations.map((m) => m.name)
    expect(names.at(-1)).toBe('20261209_100000_visit_confirmation')
    expect(names.at(-2)).toBe('20261208_100000_website_payment_hours')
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

  it('up adds the columns and the enum, all guarded', () => {
    const text = sqlOf(up)
    expect(text).toContain(
      "WHERE t.typname = 'enum_bookings_visit_confirmed_by' AND n.nspname = 'payload'",
    )
    expect(text).toContain(
      `CREATE TYPE "payload"."enum_bookings_visit_confirmed_by" AS ENUM('scan', 'auto');`,
    )
    expect(text).toContain(
      'ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "visit_confirmed_at" timestamp(3) with time zone;',
    )
    expect(text).toContain(
      'ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "visit_confirmed_by" "payload"."enum_bookings_visit_confirmed_by";',
    )
    expect(text).toContain(
      'ALTER TABLE "payload"."bookings" ADD COLUMN IF NOT EXISTS "problem_reported_at" timestamp(3) with time zone;',
    )
    expect(text.match(/ADD COLUMN(?! IF NOT EXISTS)/g)).toBeNull()
  })

  it('leaves _bookings_v alone: bookings are not versioned', () => {
    expect(sqlOf(up) + sqlOf(down)).not.toContain('"_bookings_v"')
  })

  it('down drops the columns, then the enum', () => {
    const text = sqlOf(down)
    for (const column of ['visit_confirmed_at', 'visit_confirmed_by', 'problem_reported_at']) {
      expect(text).toContain(`ALTER TABLE "payload"."bookings" DROP COLUMN IF EXISTS "${column}";`)
    }
    expect(text).toContain('DROP TYPE IF EXISTS "payload"."enum_bookings_visit_confirmed_by";')
    expect(text.indexOf('DROP TYPE')).toBeGreaterThan(text.lastIndexOf('DROP COLUMN'))
  })
})
