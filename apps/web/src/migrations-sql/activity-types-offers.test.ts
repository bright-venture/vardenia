import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ACTIVITY_LEVEL_SLUGS, ACTIVITY_TYPE_SLUGS } from '@vardenia/core/attributes'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

const NAME = '20261216_100000_activity_types_offers'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')

describe(`migration ${NAME}`, () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain(NAME)
  })

  it('lists every kind of activity and level core knows, in both enums', () => {
    const kinds = ACTIVITY_TYPE_SLUGS.map((slug) => `'${slug}'`).join(', ')
    expect(up).toContain(`"enum_businesses_visit_activity_types" AS ENUM(${kinds})`)
    expect(up).toContain(`"enum_businesses_visit_activity_offers_activity_type" AS ENUM(${kinds})`)
    const levels = ACTIVITY_LEVEL_SLUGS.map((slug) => `'${slug}'`).join(', ')
    expect(up).toContain(`"enum_businesses_visit_activity_offers_level" AS ENUM(${levels})`)
  })

  it('creates both tables under the listing, row security on', () => {
    for (const table of ['businesses_visit_activity_types', 'businesses_visit_activity_offers']) {
      expect(up).toContain(`CREATE TABLE IF NOT EXISTS "payload"."${table}"`)
      expect(up).toContain(`ALTER TABLE "payload"."${table}" ENABLE ROW LEVEL SECURITY`)
    }
    expect(up).toContain('REFERENCES "payload"."businesses"("id") ON DELETE cascade')
    expect(up).toContain('"price" numeric NOT NULL')
  })

  it('keeps an activity listing per-person price as one line, only for activities', () => {
    expect(up).toContain("'Per person'")
    expect(up).toContain(`adult."kind" = 'per-person'`)
    expect(up).toContain(`child."kind" = 'child'`)
    expect(up).toContain(`s."value" = 'activities'`)
    expect(up).toContain('ON CONFLICT ("id") DO NOTHING')
    // Nothing is dropped or deleted on the way up.
    expect(up).not.toMatch(/DROP |DELETE FROM|ALTER TABLE \S+ DROP/)
  })

  it('drops only what it created', () => {
    expect(down).toContain('DROP TABLE IF EXISTS "payload"."businesses_visit_activity_offers"')
    expect(down).toContain('DROP TABLE IF EXISTS "payload"."businesses_visit_activity_types"')
    expect(down).not.toContain('businesses_guest_prices')
  })
})
