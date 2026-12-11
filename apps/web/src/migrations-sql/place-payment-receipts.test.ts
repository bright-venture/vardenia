import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

const source = readFileSync(
  join(__dirname, '../migrations/20261211_140000_place_payment_receipts.ts'),
  'utf8',
)
const [up = '', down = ''] = source.split('export async function down')

describe('migration 20261211_140000_place_payment_receipts', () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain('20261211_140000_place_payment_receipts')
  })

  it('checks before it creates, and never touches existing rows or the payment lines', () => {
    expect(up).toContain('CREATE TABLE IF NOT EXISTS "payload"."place_payment_receipts"')
    expect(up).toContain('ADD COLUMN IF NOT EXISTS "place_payment_receipts_id"')
    expect(up).toContain('EXCEPTION WHEN duplicate_object')
    expect(up).not.toMatch(/UPDATE "payload"|INSERT INTO|DELETE FROM/)
    expect(up).not.toContain('businesses_submission_payments')
  })

  it('turns row level security on, like every other table', () => {
    expect(up).toContain('ALTER TABLE "payload"."place_payment_receipts" ENABLE ROW LEVEL SECURITY')
  })

  it('can be undone', () => {
    expect(down).toContain('DROP TABLE IF EXISTS "payload"."place_payment_receipts"')
  })
})
