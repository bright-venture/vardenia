import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

/**
 * The sales owner is gone (22 December 2026): nothing read or wrote it and no
 * listing held one. Dropping the column drops its index and its link to users.
 */
const NAME = '20261222_150000_drop_sales_owner'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')
const upSql = up.split('sql`')[1] ?? ''
const downSql = down.split('sql`')[1] ?? ''

describe(`migration ${NAME}`, () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain(NAME)
  })

  it('drops only that column, safely', () => {
    expect(upSql).toContain("SET LOCAL lock_timeout = '5s'")
    expect(upSql).toContain('"payload"."businesses" DROP COLUMN IF EXISTS "sales_owner_id"')
    expect(upSql.match(/DROP/g)).toHaveLength(1)
  })

  it('down puts the column, its link to users and its index back', () => {
    expect(downSql).toContain('ADD COLUMN IF NOT EXISTS "sales_owner_id" integer')
    expect(downSql).toContain('REFERENCES "payload"."users"("id") ON DELETE set null')
    expect(downSql).toContain('"businesses_sales_owner_idx"')
  })
})
