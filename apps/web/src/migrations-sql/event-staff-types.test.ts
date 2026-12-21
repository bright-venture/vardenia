import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'
import { EVENT_TYPES } from '../lib/staff-request-event-types'

const source = readFileSync(
  join(__dirname, '../migrations/20261214_100000_event_staff_types.ts'),
  'utf8',
)
const [up = '', down = ''] = source.split('export async function down')

describe('migration 20261214_100000_event_staff_types', () => {
  it('is registered', () => {
    expect(migrations.map((m) => m.name)).toContain('20261214_100000_event_staff_types')
  })

  it('adds every event type the form offers that the first migration did not have', () => {
    const first = ['wedding', 'private-dinner', 'corporate', 'other']
    for (const type of EVENT_TYPES.filter((value) => !first.includes(value))) {
      expect(up).toContain(`ADD VALUE IF NOT EXISTS '${type}'`)
    }
  })

  it('only adds values on the way up, and down maps new values to other before rebuilding', () => {
    expect(up).not.toMatch(/DROP|UPDATE "payload"/)
    expect(down.indexOf(`SET "event_type" = 'other'`)).toBeLessThan(down.indexOf('DROP TYPE'))
  })
})
