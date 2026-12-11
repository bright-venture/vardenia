import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

const source = readFileSync(
  join(__dirname, '../migrations/20261210_120000_pending_reminder.ts'),
  'utf8',
)
const [up = '', down = ''] = source.split('export async function down')

describe('migration 20261210_120000_pending_reminder', () => {
  it('is registered right after room_blocks', () => {
    const names = migrations.map((m) => m.name)
    const at = names.indexOf('20261210_120000_pending_reminder')
    expect(at).toBeGreaterThan(0)
    expect(names[at - 1]).toBe('20261210_110000_room_blocks')
  })

  it('adds one column if missing and touches no row', () => {
    expect(up).toContain('ADD COLUMN IF NOT EXISTS "owner_reminded_at"')
    expect(up).not.toMatch(/UPDATE "payload"|INSERT INTO|DELETE FROM/)
  })

  it('drops only that column going down', () => {
    expect(down).toContain('DROP COLUMN IF EXISTS "owner_reminded_at"')
  })
})
