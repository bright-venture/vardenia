import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

/**
 * Seasonality (year round, summer, winter) is gone (22 December 2026): nothing
 * on the site read it and no listing held a value. Its table and type go.
 */
const NAME = '20261222_130000_drop_seasonality'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')
const upSql = up.split('sql`')[1] ?? ''
const downSql = down.split('sql`')[1] ?? ''

describe(`migration ${NAME}`, () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain(NAME)
  })

  it('drops the table, then its type, safely', () => {
    expect(upSql).toContain("SET LOCAL lock_timeout = '5s'")
    expect(upSql).toContain('DROP TABLE IF EXISTS "payload"."businesses_seasonality"')
    expect(upSql).toContain('DROP TYPE IF EXISTS "payload"."enum_businesses_seasonality"')
    expect(upSql.indexOf('DROP TABLE')).toBeLessThan(upSql.indexOf('DROP TYPE'))
    expect(upSql).not.toMatch(/DROP TABLE[^;]*_v_/)
  })

  it('down puts the type, the table and its indexes back', () => {
    expect(downSql).toContain("AS ENUM('year-round', 'summer', 'winter')")
    expect(downSql).toContain('CREATE TABLE IF NOT EXISTS "payload"."businesses_seasonality"')
    expect(downSql).toContain('"businesses_seasonality_parent_idx"')
  })
})
