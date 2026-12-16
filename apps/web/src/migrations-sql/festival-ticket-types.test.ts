import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

const NAME = '20261215_140000_festival_ticket_types'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')

describe(`migration ${NAME}`, () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain(NAME)
  })
  it('creates the ticket table under each edition, row security on', () => {
    expect(up).toContain(
      'CREATE TABLE IF NOT EXISTS "payload"."businesses_visit_festival_dates_tickets"',
    )
    expect(up).toContain('"_parent_id" varchar NOT NULL')
    expect(up).toContain(
      'REFERENCES "payload"."businesses_visit_festival_dates"("id") ON DELETE cascade',
    )
    expect(up).toContain('ENABLE ROW LEVEL SECURITY')
  })
  it('keeps a saved edition price as a ticket before the old column goes', () => {
    expect(up.indexOf('INSERT INTO')).toBeGreaterThan(-1)
    expect(up.indexOf('INSERT INTO')).toBeLessThan(
      up.indexOf('DROP COLUMN IF EXISTS "ticket_price"'),
    )
    expect(up).toContain("column_name = 'ticket_price'")
  })
  it('goes back to one price per edition, the cheapest ticket', () => {
    expect(down).toContain('ADD COLUMN IF NOT EXISTS "ticket_price" numeric')
    expect(down).toContain('min("price")')
    expect(down.indexOf('UPDATE')).toBeLessThan(down.indexOf('DROP TABLE IF EXISTS'))
  })
})
