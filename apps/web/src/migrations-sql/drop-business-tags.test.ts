import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

/**
 * Editorial tags are gone (22 December 2026): nothing read them and no listing
 * held one. A list of text values has no table of its own (it lives in the
 * shared "businesses_texts" table, told apart by its path), so only its rows go.
 */
const NAME = '20261222_140000_drop_business_tags'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')
const upSql = up.split('sql`')[1] ?? ''

describe(`migration ${NAME}`, () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain(NAME)
  })

  it('deletes only the tag rows, and nothing else', () => {
    expect(upSql).toContain(`DELETE FROM "payload"."businesses_texts" WHERE "path" = 'tags'`)
    expect(upSql.match(/DELETE/g)).toHaveLength(1)
    expect(upSql).not.toMatch(/DROP|TRUNCATE/)
  })

  it('has nothing to put back', () => {
    expect(down).not.toMatch(/INSERT|CREATE/)
  })
})
