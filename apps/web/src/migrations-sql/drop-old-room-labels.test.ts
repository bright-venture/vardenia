import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'
import { bookingRulesField } from '../fields/bookingRules'

const NAME = '20261215_110000_drop_old_room_labels'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')

describe(`migration ${NAME}`, () => {
  it('is registered after the migration that created the table', () => {
    const names = migrations.map((m) => m.name)
    expect(names).toContain(NAME)
    expect(names.indexOf(NAME)).toBeGreaterThan(names.indexOf('20260915_120830_room_types_booking'))
  })

  it('refuses to drop labels a listing with no room types would lose, before dropping anything', () => {
    expect(up).toContain('RAISE EXCEPTION')
    expect(up.indexOf('RAISE EXCEPTION')).toBeLessThan(up.indexOf('DROP TABLE'))
    expect(up).toContain('"payload"."room_types"')
  })

  it('drops only the listing-level label table, idempotently, and never the booking history column', () => {
    expect(up).toContain('DROP TABLE IF EXISTS "payload"."businesses_booking_room_types" CASCADE')
    expect(up).not.toMatch(/room_type"?\s*;|DROP COLUMN/i)
    expect(up).not.toContain('"payload"."bookings"')
  })

  it('can come back, empty, with the shape the collection had', () => {
    expect(down).toContain('CREATE TABLE IF NOT EXISTS "payload"."businesses_booking_room_types"')
    for (const column of [
      '"_order"',
      '"_parent_id"',
      '"id" varchar PRIMARY KEY',
      '"label"',
      '"note"',
      '"price"',
    ]) {
      expect(down).toContain(column)
    }
  })

  it('has the collection no longer declare the field', () => {
    const names = (fields: unknown): string[] =>
      (Array.isArray(fields) ? fields : []).flatMap((f: { name?: string; fields?: unknown }) => [
        ...(f.name ? [f.name] : []),
        ...names(f.fields),
      ])
    expect(names((bookingRulesField as { fields?: unknown }).fields)).not.toContain('roomTypes')
  })
})
