import { describe, expect, it } from 'vitest'
import { categoryOptions } from '../collections/options'
import { migrations } from '../migrations'
import { up, down } from '../migrations/20261222_160000_brand_kind'

/** A brand's kind (22 December 2026): the column, its backfill, and the way back. */
const text = (fn: typeof up) => {
  const parts: string[] = []
  const db = {
    execute: async (q: { queryChunks?: unknown[] }) => parts.push(JSON.stringify(q.queryChunks)),
  }
  return fn({ db } as never).then(() => parts.join(''))
}

describe('brand kind migration', () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain('20261222_160000_brand_kind')
  })

  it('has an enum with exactly the category slugs the field offers', async () => {
    const sql = await text(up)
    for (const { value } of categoryOptions) expect(sql).toContain(`'${value}'`)
    const listed = (sql.match(/ENUM\(([^)]*)\)/)?.[1] ?? '').split(',').length
    expect(listed).toBe(categoryOptions.length)
  })

  it("adds the column and fills it from the brand's listings, locking for at most 5s", async () => {
    const sql = await text(up)
    expect(sql).toContain("lock_timeout = '5s'")
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS')
    expect(sql).toMatch(/UPDATE .*brands/)
    expect(sql).toContain('brand_id')
  })

  it('goes back by dropping the column and the type', async () => {
    const sql = await text(down)
    expect(sql).toContain('DROP COLUMN IF EXISTS')
    expect(sql).toContain('DROP TYPE IF EXISTS')
  })
})
