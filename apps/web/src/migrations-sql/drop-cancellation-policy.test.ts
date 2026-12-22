import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

/**
 * The free-text cancellation policy is gone (22 December 2026): no listing had
 * one, only staff could write it, and the cancellation notice in hours is the
 * rule that is enforced and shown. Only its own column goes (it is localised,
 * so it lives in the locales table).
 */
const NAME = '20261222_120000_drop_cancellation_policy'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')
const upSql = up.split('sql`')[1] ?? ''
const downSql = down.split('sql`')[1] ?? ''

describe(`migration ${NAME}`, () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain(NAME)
  })

  it('drops only that column, from the locales table, safely', () => {
    expect(upSql).toContain("SET LOCAL lock_timeout = '5s'")
    expect(upSql).toContain(
      '"payload"."businesses_locales" DROP COLUMN IF EXISTS "booking_cancellation_policy"',
    )
    expect(upSql.match(/DROP COLUMN/g)).toHaveLength(1)
  })

  it('down puts the column back', () => {
    expect(downSql).toContain('ADD COLUMN IF NOT EXISTS "booking_cancellation_policy" varchar')
  })
})
