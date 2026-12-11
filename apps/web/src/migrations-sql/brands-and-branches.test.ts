import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

const source = readFileSync(
  join(__dirname, '../migrations/20261211_120000_brands_and_branches.ts'),
  'utf8',
)
const [up = '', down = ''] = source.split('export async function down')

describe('migration 20261211_120000_brands_and_branches', () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain('20261211_120000_brands_and_branches')
  })

  it('only adds, and only what is missing', () => {
    expect(up).toContain('ADD COLUMN IF NOT EXISTS "branch_of_id" integer')
    expect(up).toContain(
      'ADD COLUMN IF NOT EXISTS "branch_add_ons_free_branches" numeric DEFAULT 2',
    )
    expect(up).toContain('ADD COLUMN IF NOT EXISTS "branch_add_ons_extra_branch_price" numeric')
    expect(up).toContain('CREATE TABLE IF NOT EXISTS "payload"."brands_former_slugs"')
    expect(up).toContain('CREATE INDEX IF NOT EXISTS "businesses_branch_of_idx"')
    expect(up).toContain('CREATE INDEX IF NOT EXISTS "brands_former_slugs_slug_idx"')
    expect(up).not.toMatch(/\bDROP\b|UPDATE "|ALTER COLUMN|DELETE FROM/)
  })

  it('keeps a deleted source from breaking its branches', () => {
    expect(up).toMatch(/REFERENCES "payload"\."businesses"\("id"\) ON DELETE set null/)
  })

  it('goes down by removing what it added', () => {
    expect(down).toContain('DROP TABLE IF EXISTS "payload"."brands_former_slugs"')
    expect(down).toContain('DROP COLUMN IF EXISTS "branch_of_id"')
    expect(down).toContain('DROP COLUMN IF EXISTS "branch_add_ons_free_branches"')
  })
})
