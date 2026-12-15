import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AMENITY_SLUGS, BASE_AMENITY_SLUGS, GUEST_PRICE_SLUGS } from '@vardenia/core'
import { migrations } from '../migrations'

const NAME = '20261215_100000_guest_prices_amenities'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')

describe(`migration ${NAME}`, () => {
  it('is registered, last', () => {
    expect(migrations.at(-1)?.name).toBe(NAME)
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
  it('goes back to the sixteen amenities', () => {
    expect(down).toContain(`AS ENUM(${BASE_AMENITY_SLUGS.map((s) => `'${s}'`).join(', ')})`)
    expect(down).toContain('DROP TABLE IF EXISTS "payload"."businesses_guest_prices"')
  })
})
