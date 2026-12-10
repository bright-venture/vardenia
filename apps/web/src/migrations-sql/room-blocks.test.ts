import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

const source = readFileSync(join(__dirname, '../migrations/20261210_110000_room_blocks.ts'), 'utf8')
const [up = '', down = ''] = source.split('export async function down')

describe('migration 20261210_110000_room_blocks', () => {
  it('is registered after staff_request_cancelled', () => {
    const names = migrations.map((m) => m.name)
    const at = names.indexOf('20261210_110000_room_blocks')
    expect(at).toBeGreaterThan(0)
    expect(names.indexOf('20261210_100000_staff_request_cancelled')).toBeLessThan(at)
  })

  it('creates the table only if it is missing and leaves existing rows alone', () => {
    expect(up).toContain('CREATE TABLE IF NOT EXISTS "payload"."room_blocks"')
    expect(up).not.toMatch(/UPDATE "payload"|INSERT INTO|DELETE FROM|DROP TABLE/)
  })

  it('makes the room guarantee subtract the blocked rooms', () => {
    expect(up).toContain('FROM "payload"."room_blocks" k')
    expect(up).toContain('taken + blocked + line.wanted > COALESCE(allowed, 0)')
  })

  it('goes back to the guarantee without blocks, then drops the table', () => {
    expect(down).toContain('taken + line.wanted > COALESCE(allowed, 0)')
    expect(down).not.toContain('taken + blocked')
    expect(down).toContain('DROP TABLE IF EXISTS "payload"."room_blocks"')
  })
})
