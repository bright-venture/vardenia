import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GOVERNORATES, WEBSITE_REGIONS } from '@vardenia/core'
import { migrations } from '../migrations'

/**
 * The website's own region and town (18 December 2026). The SQL repeats core's
 * lists, so these tests keep the two the same.
 */
const NAME = '20261218_140000_website_location'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')
const upSql = up.split('sql`')[1] ?? ''

describe(`migration ${NAME}`, () => {
  it('is registered, last', () => {
    expect(migrations.at(-1)?.name).toBe(NAME)
  })

  it("creates the region enum with exactly core's nine regions", () => {
    const values = /AS ENUM\(([^)]*)\)/.exec(upSql)?.[1] ?? ''
    expect(values.split(',').map((v) => v.trim().replace(/'/g, ''))).toEqual(
      WEBSITE_REGIONS.map((r) => r.slug),
    )
  })

  it("fills the town from every one of core's cities, with the same names", () => {
    const rows = [...upSql.matchAll(/\('([a-z-]+)', '([^']+)', '([^']+)'\)/g)].map((m) => [
      m[1],
      m[2],
      m[3],
    ])
    const cities = GOVERNORATES.flatMap((g) => g.cities.map((c) => [c.slug, c.en, c.ar]))
    expect(rows).toEqual(cities)
  })

  it('only adds: it never changes a magazine region or city value', () => {
    expect(upSql).not.toMatch(/SET\s+"governorate"/)
    expect(upSql).not.toMatch(/SET\s+"city"/)
    expect(upSql).toContain('DROP NOT NULL')
    expect(upSql).toContain("SET LOCAL lock_timeout = '5s'")
    expect(upSql).toContain('IF NOT EXISTS')
  })

  it('down drops the new columns and restores NOT NULL', () => {
    expect(down).toContain('SET NOT NULL')
    expect(down).toContain('DROP COLUMN IF EXISTS "region"')
    expect(down).toContain('DROP TYPE IF EXISTS "payload"."enum_businesses_region"')
  })
})
