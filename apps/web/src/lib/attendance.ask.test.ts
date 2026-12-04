import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import { askGuestsAboutVisits } from './attendance'

/** Task 8: which bookings the hourly job selects for "Did you go?". */

const NOW = new Date('2026-12-20T12:00:00Z')
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString()

const row = (id: number, end: string, durationMode?: string) => ({
  id,
  status: 'confirmed',
  start: hoursAgo(5),
  end,
  ...(durationMode ? { durationMode } : {}),
  customer: { id: 1, name: 'A', email: 'a@example.com' },
  business: { id: 9, name: 'Em Sherif' },
})

const harness = (docs: unknown[]) => {
  const find = vi.fn(async () => ({ docs }))
  const update = vi.fn(async () => ({ docs: [{ id: 1 }] }))
  const sendEmail = vi.fn(async () => undefined)
  const findByID = vi.fn(async () => ({ name: 'Em Sherif' }))
  return {
    payload: { find, update, sendEmail, findByID } as unknown as Payload,
    find,
    update,
    sendEmail,
  }
}

describe('askGuestsAboutVisits and the duration tag', () => {
  it('selects open bookings that ended now, and 2h ones only after two hours', async () => {
    const h = harness([])
    await askGuestsAboutVisits(h.payload, NOW)
    const where = JSON.stringify((h.find.mock.calls[0] as unknown as [{ where: unknown }])[0].where)
    expect(where).toContain(hoursAgo(2)) // the 2h cut-off is still there
    expect(where).toContain('"durationMode":{"equals":"open"}')
    expect(where).toContain(NOW.toISOString()) // open ones: ended by now
  })

  it('asks an open booking that ended a minute ago, and holds a 2h one back', async () => {
    const h = harness([
      row(1, hoursAgo(0.02), 'open'),
      row(2, hoursAgo(1), '2h'),
      row(3, hoursAgo(1)),
      row(4, hoursAgo(3)),
    ])
    const result = await askGuestsAboutVisits(h.payload, NOW)
    expect(result.asked).toBe(2) // 1 (open) and 4 (old, no field)
    expect(result.skipped).toBe(2)
  })
})
