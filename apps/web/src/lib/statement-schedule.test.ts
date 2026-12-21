import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'

const drawUp = vi.fn()
vi.mock('./statements', () => ({ drawUpStatements: (...args: unknown[]) => drawUp(...args) }))

import { drawUpDueStatements, dueStatementPeriod } from './statement-schedule'

// The retention job runs at 03:41 UTC, 05:41 or 06:41 in Beirut: the same day.
const at = (day: string) => new Date(`${day}T03:41:00.000Z`)

describe('which month is due', () => {
  it('is the month before, on the day it can first be drawn up (the 8th)', () => {
    expect(dueStatementPeriod(at('2027-01-08'))).toBe('2026-12')
    expect(dueStatementPeriod(at('2027-02-08'))).toBe('2027-01')
    expect(dueStatementPeriod(at('2026-12-08'))).toBe('2026-11')
  })

  it('is nothing on any other day', () => {
    expect(dueStatementPeriod(at('2027-01-07'))).toBeNull()
    expect(dueStatementPeriod(at('2027-01-09'))).toBeNull()
    expect(dueStatementPeriod(at('2027-01-01'))).toBeNull()
  })

  it('reads the day in Beirut, not in UTC', () => {
    // 21:30 UTC on the 7th is already the 8th, 00:30 or 23:30... in Beirut in winter (UTC+2).
    expect(dueStatementPeriod(new Date('2027-01-07T22:30:00.000Z'))).toBe('2026-12')
  })
})

describe('drawing up the due month', () => {
  it('does nothing and touches no data on other days', async () => {
    drawUp.mockReset()
    const result = await drawUpDueStatements({} as Payload, at('2027-01-20'))
    expect(result).toBeNull()
    expect(drawUp).not.toHaveBeenCalled()
  })

  it('draws up the month once on its day', async () => {
    drawUp.mockReset()
    drawUp.mockResolvedValue({ period: '2026-12', created: 2 })
    const payload = {} as Payload
    const now = at('2027-01-08')
    const result = await drawUpDueStatements(payload, now)
    expect(drawUp).toHaveBeenCalledWith(payload, '2026-12', now)
    expect(result).toEqual({ period: '2026-12', created: 2 })
  })
})
