import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations/index'
import { STAFF_REQUEST_STATUSES } from '../collections/StaffRequests'

/**
 * Event Staff cancellation (10 December 2026, docs/EVENT-STAFF-PRD.md D2): one
 * new value on the request status enum, added safely.
 */
const source = readFileSync(
  new URL('../migrations/20261210_100000_staff_request_cancelled.ts', import.meta.url),
  'utf8',
)
const [up = '', down = ''] = source.split('export async function down')

describe('migration 20261210_100000_staff_request_cancelled', () => {
  it('is registered last, right after visit_confirmation', () => {
    const names = migrations.map((m) => m.name)
    expect(names.at(-1)).toBe('20261210_100000_staff_request_cancelled')
    expect(names.at(-2)).toBe('20261209_100000_visit_confirmation')
  })

  it('adds cancelled only if it is missing, and uses it nowhere', () => {
    expect(up).toContain(
      `ALTER TYPE "payload"."enum_staff_requests_status" ADD VALUE IF NOT EXISTS 'cancelled'`,
    )
    expect(up).not.toMatch(/UPDATE|INSERT/)
  })

  it('rolls back to exactly the statuses before it', () => {
    const before = STAFF_REQUEST_STATUSES.filter((status) => status !== 'cancelled')
    expect(down).toContain(`AS ENUM(${before.map((s) => `'${s}'`).join(', ')})`)
  })
})
