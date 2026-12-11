import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

const source = readFileSync(join(__dirname, '../migrations/20261211_160000_paid_with.ts'), 'utf8')
const [up = '', down = ''] = source.split('export async function down')

describe('migration 20261211_160000_paid_with', () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain('20261211_160000_paid_with')
  })

  it('only adds an empty column with its key and index, and down takes them off', () => {
    expect(up).toContain('ADD COLUMN IF NOT EXISTS "paid_with_id" integer')
    expect(up).toContain('ON DELETE set null')
    expect(up).toContain('CREATE INDEX IF NOT EXISTS "businesses_paid_with_idx"')
    expect(up).not.toMatch(/DROP|NOT NULL|UPDATE "payload"/)
    expect(down).toContain('DROP COLUMN IF EXISTS "paid_with_id"')
  })
})
