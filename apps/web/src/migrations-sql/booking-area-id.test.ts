import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

const source = readFileSync(
  join(__dirname, '../migrations/20261210_130000_booking_area_id.ts'),
  'utf8',
)
const [up = '', down = ''] = source.split('export async function down')

describe('migration 20261210_130000_booking_area_id', () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain('20261210_130000_booking_area_id')
  })

  it('only adds a nullable column, if it is missing', () => {
    expect(up).toContain('ADD COLUMN IF NOT EXISTS "area_id" varchar')
    expect(up).not.toMatch(/NOT NULL|DROP|UPDATE|ALTER COLUMN/)
  })

  it('goes down by dropping the column if it exists', () => {
    expect(down).toContain('DROP COLUMN IF EXISTS "area_id"')
  })
})
