import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

const source = readFileSync(
  join(__dirname, '../migrations/20261214_120000_stay_weekend_nights.ts'),
  'utf8',
)
const [up = '', down = ''] = source.split('export async function down')

/** The owner's weekend nights column (14 December 2026): additive and safe to re-run. */
describe('migration 20261214_120000_stay_weekend_nights', () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain('20261214_120000_stay_weekend_nights')
  })

  it('adds one nullable column, only if missing, and the way back drops it', () => {
    expect(up).toContain('ADD COLUMN IF NOT EXISTS "stay_weekend_nights" varchar;')
    expect(up).not.toMatch(/NOT NULL|DEFAULT/)
    expect(down).toContain('DROP COLUMN IF EXISTS "stay_weekend_nights"')
  })
})
