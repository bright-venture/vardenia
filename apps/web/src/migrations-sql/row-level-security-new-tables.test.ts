import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

/**
 * Row level security on every `payload` table again (16 December 2026): five
 * tables made after September had it off.
 */
const NAME = '20261216_130000_row_level_security_new_tables'
const source = readFileSync(join(__dirname, `../migrations/${NAME}.ts`), 'utf8')
const [up = '', down = ''] = source.split('export async function down')
const upSql = up.split('sql`')[1] ?? ''

describe(`migration ${NAME}`, () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain(NAME)
  })

  it('enables row level security on every table in the payload schema', () => {
    expect(upSql).toContain("FROM pg_tables WHERE schemaname = 'payload'")
    expect(upSql).toContain('ENABLE ROW LEVEL SECURITY')
    expect(upSql).toContain("SET LOCAL lock_timeout = '5s'")
  })

  it('never forces it, adds no policy and never turns it off', () => {
    expect(upSql).not.toContain('FORCE')
    expect(upSql).not.toContain('CREATE POLICY')
    expect(upSql).not.toContain('DISABLE')
    expect(down).not.toContain('sql`')
  })
})
