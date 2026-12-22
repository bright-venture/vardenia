import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

/** The last booking before closing, and the kitchen's and the bar's closing times (22 December 2026). */
const NAME = '20261222_160000_last_booking_and_closing_times'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')
const upSql = up.split('sql`')[1] ?? ''
const downSql = down.split('sql`')[1] ?? ''
const COLUMNS = ['booking_last_booking_minutes', 'visit_kitchen_closes_at', 'visit_bar_closes_at']

describe(`migration ${NAME}`, () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain(NAME)
  })

  it('only adds, and starts every listing at an hour', () => {
    expect(upSql).toContain("SET LOCAL lock_timeout = '5s'")
    for (const column of COLUMNS) expect(upSql).toContain(`ADD COLUMN IF NOT EXISTS "${column}"`)
    expect(upSql).toContain("AS ENUM('30', '60', '90', '120')")
    expect(upSql).toContain("DEFAULT '60'")
    expect(upSql).not.toMatch(/DROP|UPDATE|DELETE/)
  })

  it('down removes the three columns and the enum', () => {
    for (const column of COLUMNS) expect(downSql).toContain(`DROP COLUMN IF EXISTS "${column}"`)
    expect(downSql).toContain('DROP TYPE IF EXISTS')
  })
})
