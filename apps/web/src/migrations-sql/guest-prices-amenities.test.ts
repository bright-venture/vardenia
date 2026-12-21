import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  AMENITY_SLUGS,
  BASE_AMENITY_SLUGS,
  GUEST_PRICE_SLUGS,
  TOUR_LANGUAGES,
  GOVERNORATES,
} from '@vardenia/core'
import { migrations } from '../migrations'

const NAME = '20261215_100000_guest_prices_amenities'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')

describe(`migration ${NAME}`, () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain(NAME)
  })
  it('adds every new amenity, and only appends', () => {
    for (const slug of AMENITY_SLUGS.filter((s) => !BASE_AMENITY_SLUGS.includes(s))) {
      expect(up).toContain(`ADD VALUE IF NOT EXISTS '${slug}'`)
    }
    expect(up).not.toMatch(/DROP |DELETE FROM|UPDATE "payload"|RENAME/)
  })
  it('creates the guest price kinds the collection offers', () => {
    expect(up).toContain(`AS ENUM(${GUEST_PRICE_SLUGS.map((s) => `'${s}'`).join(', ')})`)
    expect(up).toContain('CREATE TABLE IF NOT EXISTS "payload"."businesses_guest_prices"')
    expect(up).toContain('ADD COLUMN IF NOT EXISTS "free_entry" boolean DEFAULT false')
  })
  it('creates the visit detail tables and columns, row security on', () => {
    for (const table of [
      'businesses_guest_prices',
      'businesses_visit_festival_dates',
      'businesses_visit_departures',
      'businesses_visit_languages',
      'businesses_visit_event_nights',
      'businesses_visit_area_served',
    ]) {
      expect(up).toContain(`ALTER TABLE "payload"."${table}" ENABLE ROW LEVEL SECURITY`)
      expect(down).toContain(`DROP TABLE IF EXISTS "payload"."${table}"`)
    }
    for (const column of [
      'visit_ticket_url',
      'visit_season_from',
      'visit_min_age',
      'visit_service_type',
    ]) {
      expect(up).toContain(`ADD COLUMN IF NOT EXISTS "${column}"`)
      expect(down).toContain(`DROP COLUMN IF EXISTS "${column}"`)
    }
    expect(up).toContain(`AS ENUM(${GOVERNORATES.map((g) => `'${g.slug}'`).join(', ')})`)
    expect(up).toContain('"ticket_price" numeric')
    expect(up).toContain(`AS ENUM(${TOUR_LANGUAGES.map((s) => `'${s}'`).join(', ')})`)
  })
  it('goes back to the sixteen amenities', () => {
    expect(down).toContain(`AS ENUM(${BASE_AMENITY_SLUGS.map((s) => `'${s}'`).join(', ')})`)
    expect(down).toContain('DROP TABLE IF EXISTS "payload"."businesses_guest_prices"')
  })
})
