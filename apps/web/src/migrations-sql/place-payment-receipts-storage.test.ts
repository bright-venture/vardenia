import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'
import { PlacePaymentReceipts } from '../collections/PlacePaymentReceipts'

const source = readFileSync(
  join(__dirname, '../migrations/20261214_125000_place_payment_receipts_storage.ts'),
  'utf8',
)
const [up = '', down = ''] = source.split('export async function down')

describe('migration 20261214_125000_place_payment_receipts_storage', () => {
  it('is registered after the table is created', () => {
    const names = migrations.map((m) => m.name)
    expect(names).toContain('20261214_125000_place_payment_receipts_storage')
    expect(names.indexOf('20261214_125000_place_payment_receipts_storage')).toBeGreaterThan(
      names.indexOf('20261211_140000_place_payment_receipts'),
    )
  })

  it('adds the two storage columns, idempotently, and removes them on the way down', () => {
    expect(up).toContain('ADD COLUMN IF NOT EXISTS "_objectkey" varchar')
    expect(up).toContain('ADD COLUMN IF NOT EXISTS "prefix" varchar')
    expect(down).toContain('DROP COLUMN IF EXISTS "prefix"')
    expect(down).toContain('DROP COLUMN IF EXISTS "_objectkey"')
  })

  it('has the collection declare both fields, so the table never depends on the bucket being set', () => {
    const names = PlacePaymentReceipts.fields.map((f) => ('name' in f ? f.name : ''))
    expect(names).toContain('_objectKey')
    expect(names).toContain('prefix')
  })
})
