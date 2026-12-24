import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BILL_CHANGE_REASONS } from '@vardenia/core'
import { migrations } from '../migrations'

/** Why a package's bill is not its booked price (22 December 2026). */
const NAME = '20261222_180000_bill_change_reason'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = ''] = source.split('export async function down')
const upSql = up.split('sql`')[1] ?? ''

describe(`migration ${NAME}`, () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain(NAME)
  })

  it('adds two columns with every reason the code knows, and changes no row', () => {
    expect(upSql).toContain(`AS ENUM(${BILL_CHANGE_REASONS.map((r) => `'${r}'`).join(', ')})`)
    expect(upSql).toContain('ADD COLUMN IF NOT EXISTS "bill_change_reason"')
    expect(upSql).toContain('ADD COLUMN IF NOT EXISTS "bill_change_note" varchar')
    expect(upSql).not.toMatch(/DROP|UPDATE|DELETE/)
  })
})
