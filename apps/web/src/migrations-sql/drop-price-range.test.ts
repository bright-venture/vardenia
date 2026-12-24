import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

/**
 * The listing price range ($ to $$$$) is gone (22 December 2026): nobody
 * filled it in, a visitor never saw it, and it only nudged the similar-places
 * ranking. Guest prices say what a visitor pays. Only its own column, index
 * and type go.
 */
const NAME = '20261222_110000_drop_price_range'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')
const upSql = up.split('sql`')[1] ?? ''
const downSql = down.split('sql`')[1] ?? ''

describe(`migration ${NAME}`, () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain(NAME)
  })

  it('drops the column, then its type, safely', () => {
    expect(upSql).toContain("SET LOCAL lock_timeout = '5s'")
    expect(upSql).toContain('DROP COLUMN IF EXISTS "price_range"')
    expect(upSql).toContain('DROP TYPE IF EXISTS "payload"."enum_businesses_price_range"')
    expect(upSql.indexOf('DROP COLUMN')).toBeLessThan(upSql.indexOf('DROP TYPE'))
    expect(upSql.match(/DROP COLUMN/g)).toHaveLength(1)
  })

  it('down puts the type, the column and the index back', () => {
    expect(downSql).toContain("AS ENUM('1', '2', '3', '4')")
    expect(downSql).toContain('ADD COLUMN IF NOT EXISTS "price_range"')
    expect(downSql).toContain('"businesses_price_range_idx"')
  })
})
