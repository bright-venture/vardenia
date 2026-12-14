import { describe, expect, it } from 'vitest'
import { billIsOpen, billOpensAt } from './bill-opens'

/** When the owner may enter the bill (14 December 2026: stays from check-out day). */
describe('billOpensAt', () => {
  it('opens a restaurant table at its start, even one that runs past midnight', () => {
    const row = {
      start: '2026-12-19T20:00:00Z',
      end: '2026-12-20T01:00:00Z',
      durationMode: 'open',
    }
    expect(billOpensAt(row)?.toISOString()).toBe('2026-12-19T20:00:00.000Z')
  })

  it('opens a booking on one Beirut day at its start', () => {
    const row = { start: '2026-12-19T08:00:00Z', end: '2026-12-19T12:00:00Z' }
    expect(billOpensAt(row)?.toISOString()).toBe('2026-12-19T08:00:00.000Z')
  })

  it('opens a stay at midnight Beirut on the check-out day', () => {
    // Check-in Fri 18 Dec 14:00 Beirut, check-out Mon 21 Dec 12:00 Beirut (UTC+2).
    const row = { start: '2026-12-18T12:00:00Z', end: '2026-12-21T10:00:00Z' }
    expect(billOpensAt(row)?.toISOString()).toBe('2026-12-20T22:00:00.000Z')
  })

  it('keeps a stay closed during the stay and opens it on check-out day', () => {
    const row = { start: '2026-12-18T12:00:00Z', end: '2026-12-21T10:00:00Z' }
    expect(billIsOpen(row, new Date('2026-12-19T09:00:00Z'))).toBe(false)
    expect(billIsOpen(row, new Date('2026-12-20T21:59:00Z'))).toBe(false)
    expect(billIsOpen(row, new Date('2026-12-21T07:00:00Z'))).toBe(true)
  })

  it('is closed when the start cannot be read', () => {
    expect(billOpensAt({ start: 'not a date' })).toBeNull()
    expect(billIsOpen({ start: null })).toBe(false)
  })
})
