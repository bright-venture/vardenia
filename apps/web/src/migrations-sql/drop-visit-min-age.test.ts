import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

/**
 * The listing-wide minimum age (visit details) is gone (22 December 2026): no
 * kind of place states it any more, an activity gives it on each price-list
 * line, and no listing holds a value. Only its own column goes.
 */
const NAME = '20261222_100000_drop_visit_min_age'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')
const upSql = up.split('sql`')[1] ?? ''

describe(`migration ${NAME}`, () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain(NAME)
  })

  it('drops only the listing-wide column, safely', () => {
    expect(upSql).toContain('DROP COLUMN IF EXISTS "visit_min_age"')
    expect(upSql).toContain("SET LOCAL lock_timeout = '5s'")
    expect(upSql.match(/DROP COLUMN/g)).toHaveLength(1)
    expect(upSql).not.toMatch(/activity_offers|nightlife/)
  })

  it('down puts the column back', () => {
    expect(down).toContain('ADD COLUMN IF NOT EXISTS "visit_min_age" numeric')
  })
})
