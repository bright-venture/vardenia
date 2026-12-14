import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

const source = readFileSync(
  join(__dirname, '../migrations/20261214_120000_google_place_id.ts'),
  'utf8',
)
const [up = '', down = ''] = source.split('export async function down')

describe('migration 20261214_120000_google_place_id', () => {
  it('is registered', () => {
    expect(migrations.some((m) => m.name === '20261214_120000_google_place_id')).toBe(true)
  })
  it('only adds a nullable column and its index, idempotently', () => {
    expect(up).toContain('ADD COLUMN IF NOT EXISTS "google_place_id" varchar')
    expect(up).toContain('CREATE INDEX IF NOT EXISTS')
    expect(up).not.toMatch(/DROP|NOT NULL|UPDATE "payload"/)
  })
  it('goes down with IF EXISTS', () => {
    expect(down).toContain('DROP COLUMN IF EXISTS "google_place_id"')
    expect(down).toContain('DROP INDEX IF EXISTS')
  })
})
