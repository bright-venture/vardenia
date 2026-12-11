import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

const source = readFileSync(
  join(__dirname, '../migrations/20261211_150000_magazine_places_branches.ts'),
  'utf8',
)
const [up = '', down = ''] = source.split('export async function down')

describe('migration 20261211_150000_magazine_places_branches', () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain('20261211_150000_magazine_places_branches')
  })

  it('only adds the three nullable columns, and down takes them off', () => {
    expect(up).toContain('ADD COLUMN IF NOT EXISTS "new_branch" boolean DEFAULT false')
    expect(up).toContain('ADD COLUMN IF NOT EXISTS "same_place_as" numeric')
    expect(up).toContain('ADD COLUMN IF NOT EXISTS "address" varchar')
    expect(up).not.toMatch(/DROP|NOT NULL/)
    expect(down).toContain('DROP COLUMN IF EXISTS "new_branch"')
  })
})
