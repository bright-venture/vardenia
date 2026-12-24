import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

/** Whether a nightlife venue has a smoking section (22 December 2026). */
const NAME = '20261222_170000_nightlife_smoking_section'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')
const upSql = up.split('sql`')[1] ?? ''

describe(`migration ${NAME}`, () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain(NAME)
  })

  it('only adds one column, off for every listing', () => {
    expect(upSql).toContain("SET LOCAL lock_timeout = '5s'")
    expect(upSql).toContain(
      'ADD COLUMN IF NOT EXISTS "nightlife_smoking_section" boolean DEFAULT false',
    )
    expect(upSql).not.toMatch(/DROP|UPDATE|DELETE/)
    expect(down).toContain('DROP COLUMN IF EXISTS "nightlife_smoking_section"')
  })
})
