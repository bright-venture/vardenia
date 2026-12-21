import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

const source = readFileSync(
  join(__dirname, '../migrations/20261214_130000_wedding_requests.ts'),
  'utf8',
)
const [up = '', down = ''] = source.split('export async function down')

/** Wedding planner requests (14 December 2026): additive, safe to re-run. */
describe('migration 20261214_130000_wedding_requests', () => {
  // Ali's combined Event Staff migration (merged 15 December 2026) runs after it.
  it('is registered, before the combined staff request', () => {
    const names = migrations.map((m) => m.name)
    const wedding = names.indexOf('20261214_130000_wedding_requests')
    expect(wedding).toBeGreaterThan(-1)
    expect(names.indexOf('20261214_120000_combined_staff_request')).toBeGreaterThan(wedding)
  })

  it('adds the role and three nullable columns, only if missing', () => {
    expect(up).toContain(`ADD VALUE IF NOT EXISTS 'wedding-planner'`)
    for (const column of ['bride_name', 'groom_name', 'budget']) {
      expect(up).toContain(`ADD COLUMN IF NOT EXISTS "${column}" varchar;`)
    }
    expect(up).not.toMatch(/NOT NULL|DEFAULT|DELETE|UPDATE/)
  })

  it('the way back removes wedding requests before rebuilding the role type', () => {
    expect(down.indexOf('DELETE FROM')).toBeLessThan(down.indexOf('DROP TYPE'))
    expect(down).toContain(`AS ENUM('hostesses', 'waiters')`)
  })
})
