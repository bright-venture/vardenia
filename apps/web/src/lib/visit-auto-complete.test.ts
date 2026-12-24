import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./visit-email', () => ({ sendVisitEmail: vi.fn(async () => {}) }))
vi.mock('./report', () => ({ reportError: vi.fn(async () => {}) }))
vi.mock('./attendance', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./attendance')>()),
  alertTeam: vi.fn(async () => {}),
}))

const { sendVisitEmail } = await import('./visit-email')
const { reportError } = await import('./report')
const { alertTeam, attendanceToken } = await import('./attendance')
const {
  autoCompleteVisits,
  reportProblem,
  visitToken,
  AUTO_COMPLETE_BATCH,
  AUTO_COMPLETE_BUDGET_MS,
} = await import('./visit-confirmation')

type Row = Record<string, unknown>
type Where = Record<string, unknown>

/** A small in-memory bookings collection that understands the operators used here. */
function matches(row: Row, where: Where): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'and') return (cond as Where[]).every((w) => matches(row, w))
    const value = row[key]
    return Object.entries(cond as Record<string, unknown>).every(([op, arg]) => {
      switch (op) {
        case 'equals':
          return value === arg
        case 'exists':
          return arg ? value != null : value == null
        case 'greater_than':
          return typeof value === 'number' && value > (arg as number)
        case 'less_than_equal':
          return value != null && new Date(value as string) <= new Date(arg as string)
        default:
          throw new Error(`fake payload: unsupported operator ${op}`)
      }
    })
  })
}

function fake(rows: Row[], opts: { errors?: { message: string }[] } = {}) {
  const find = vi.fn(async (args: { where: Where; sort?: string; limit?: number }) => {
    let docs = rows.filter((r) => matches(r, args.where))
    if (args.sort) {
      const key = args.sort
      docs = [...docs].sort(
        (a, b) => new Date(a[key] as string).getTime() - new Date(b[key] as string).getTime(),
      )
    }
    return { docs: docs.slice(0, args.limit ?? 10) }
  })
  const update = vi.fn(async (args: { where: Where; data: Row }) => {
    if (opts.errors) return { docs: [], errors: opts.errors }
    const hit = rows.filter((r) => matches(r, args.where))
    hit.forEach((r) => Object.assign(r, args.data))
    return { docs: hit.map((r) => ({ id: r.id })), errors: [] }
  })
  const findByID = vi.fn(async ({ id }: { id: number }) => {
    const row = rows.find((r) => r.id === id)
    if (!row) throw Object.assign(new Error('nope'), { status: 404 })
    return { ...row }
  })
  return { payload: { find, update, findByID } as never, find, update, findByID, rows }
}

const HOUR = 3_600_000
const NOW = new Date('2030-06-02T20:00:00.000Z')
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString()
const bill = (id: number, over: Row = {}): Row => ({
  id,
  status: 'confirmed',
  amount: 40,
  amountEnteredAt: ago(24 * HOUR),
  visitConfirmedAt: null,
  problemReportedAt: null,
  ...over,
})

beforeEach(() => {
  vi.mocked(sendVisitEmail).mockClear()
  vi.mocked(reportError).mockClear()
  vi.mocked(alertTeam).mockClear()
})

describe('autoCompleteVisits', () => {
  it('does nothing one minute before 24 hours, and completes at exactly 24 hours', async () => {
    const early = fake([bill(1, { amountEnteredAt: ago(24 * HOUR - 60_000) })])
    expect(await autoCompleteVisits(early.payload, NOW)).toEqual({ completed: 0, failed: 0 })
    expect(early.update).not.toHaveBeenCalled()

    const due = fake([bill(1)])
    expect(await autoCompleteVisits(due.payload, NOW)).toEqual({ completed: 1, failed: 0 })
  })

  it('writes the completion, the instant, "auto", the system flag, and no guest answer', async () => {
    const { payload, update, rows } = fake([bill(1)])
    await autoCompleteVisits(payload, NOW)
    const call = (update.mock.calls[0] as unknown[])[0] as Record<string, unknown>
    expect(call).toMatchObject({
      collection: 'bookings',
      overrideAccess: true,
      context: { autoCompleted: true },
      data: {
        status: 'completed',
        visitConfirmedAt: NOW.toISOString(),
        visitConfirmedBy: 'auto',
      },
    })
    expect(Object.keys(call.data as object).sort()).toEqual([
      'status',
      'visitConfirmedAt',
      'visitConfirmedBy',
    ])
    expect(rows[0]).toMatchObject({ status: 'completed', visitConfirmedBy: 'auto' })
    expect(sendVisitEmail).toHaveBeenCalledWith(payload, 1, 'auto')
  })

  it('never completes a booking with no amount, a zero amount, a reported or a confirmed one', async () => {
    const rows = [
      bill(1, { amount: null }),
      bill(2, { amount: 0 }),
      bill(3, { problemReportedAt: ago(HOUR) }),
      bill(4, { visitConfirmedAt: ago(HOUR) }),
      bill(5, { status: 'pending' }),
      bill(6, { status: 'completed', visitConfirmedAt: ago(HOUR) }),
    ]
    const { payload, update } = fake(rows)
    expect(await autoCompleteVisits(payload, NOW)).toEqual({ completed: 0, failed: 0 })
    expect(update).not.toHaveBeenCalled()
    expect(sendVisitEmail).not.toHaveBeenCalled()
  })

  it('puts the same conditions on the write, so a change after the read matches nothing', async () => {
    const { payload, update } = fake([bill(1)])
    await autoCompleteVisits(payload, NOW)
    const { where } = (update.mock.calls[0] as unknown[])[0] as { where: { and: unknown[] } }
    expect(where.and).toEqual(
      expect.arrayContaining([
        { id: { equals: 1 } },
        { status: { equals: 'confirmed' } },
        { visitConfirmedAt: { exists: false } },
        { problemReportedAt: { exists: false } },
        { amount: { greater_than: 0 } },
        { amountEnteredAt: { less_than_equal: ago(24 * HOUR) } },
      ]),
    )
  })

  it('takes a batch of 20, oldest bill first', async () => {
    const rows = Array.from({ length: 25 }, (_, i) =>
      bill(i + 1, { amountEnteredAt: ago((30 + (25 - i)) * HOUR) }),
    )
    const { payload, rows: stored } = fake(rows)
    expect(AUTO_COMPLETE_BATCH).toBe(20)
    expect(await autoCompleteVisits(payload, NOW)).toEqual({ completed: 20, failed: 0 })
    // Row 1 has the oldest bill (55 h), row 25 the newest (31 h): the five newest wait.
    expect(stored.filter((r) => r.status === 'completed')).toHaveLength(20)
    expect(stored.find((r) => r.id === 1)?.status).toBe('completed')
    expect(stored.find((r) => r.id === 25)?.status).toBe('confirmed')
    expect(stored.find((r) => r.id === 21)?.status).toBe('confirmed')
  })

  it('completes once when two runs overlap', async () => {
    const { payload, rows } = fake([bill(1)])
    const results = await Promise.all([
      autoCompleteVisits(payload, NOW),
      autoCompleteVisits(payload, NOW),
    ])
    expect(rows[0]?.status).toBe('completed')
    expect(results.reduce((n, r) => n + r.completed, 0)).toBe(1)
    expect(sendVisitEmail).toHaveBeenCalledTimes(1)
  })

  it('counts a per-document refusal as failed, reports it and sends no email', async () => {
    const { payload } = fake([bill(1)], { errors: [{ message: 'guard said no' }] })
    expect(await autoCompleteVisits(payload, NOW)).toEqual({ completed: 0, failed: 1 })
    expect(sendVisitEmail).not.toHaveBeenCalled()
    expect(reportError).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(vi.mocked(reportError).mock.calls)).not.toMatch(/\d+\.\d+\.\d+/)
  })

  it('skips silently a booking that a scan completed while the write was refused', async () => {
    const rows = [bill(1)]
    const f = fake(rows)
    f.update.mockImplementation(async () => {
      Object.assign(rows[0]!, { status: 'completed', visitConfirmedBy: 'scan' })
      return { docs: [], errors: [{ message: 'changed a moment ago' }] } as never
    })
    expect(await autoCompleteVisits(f.payload, NOW)).toEqual({ completed: 0, failed: 0 })
    expect(reportError).not.toHaveBeenCalled()
    expect(sendVisitEmail).not.toHaveBeenCalled()
  })

  it('stops starting new rows once the time budget is spent, and the next run continues', async () => {
    const rows = [bill(1), bill(2), bill(3)]
    const f = fake(rows)
    let t = 0
    // The clock is read once at the start and once before each row.
    const clock = () => {
      const v = t
      t += Math.ceil(AUTO_COMPLETE_BUDGET_MS / 3)
      return v
    }
    const first = await autoCompleteVisits(f.payload, NOW, clock)
    expect(first).toEqual({ completed: 2, failed: 0 })
    expect(rows.filter((r) => r.status === 'completed')).toHaveLength(2)
    const second = await autoCompleteVisits(f.payload, NOW)
    expect(second).toEqual({ completed: 1, failed: 0 })
  })

  it('counts a thrown write as failed and carries on with the next booking', async () => {
    const { payload, update } = fake([bill(1), bill(2)])
    update.mockRejectedValueOnce(new Error('db down'))
    expect(await autoCompleteVisits(payload, NOW)).toEqual({ completed: 1, failed: 1 })
    expect(reportError).toHaveBeenCalledTimes(1)
  })

  it('still counts the completion when the email throws', async () => {
    vi.mocked(sendVisitEmail).mockRejectedValueOnce(new Error('smtp'))
    const { payload } = fake([bill(1)])
    expect(await autoCompleteVisits(payload, NOW)).toEqual({ completed: 1, failed: 0 })
    expect(reportError).toHaveBeenCalledTimes(1)
  })
})

describe('reportProblem', () => {
  const done = (over: Row = {}): Row => ({
    id: 7,
    customer: 5,
    status: 'completed',
    amount: 40,
    amountEnteredAt: ago(30 * HOUR),
    visitConfirmedAt: ago(HOUR),
    visitConfirmedBy: 'auto',
    problemReportedAt: null,
    ...over,
  })
  const emailToken = (id = 7) => attendanceToken(id)

  it('records a report from the emailed link and tells the team', async () => {
    const { payload, update, rows } = fake([done()])
    expect(
      await reportProblem({ reason: 'did-not-come', payload, token: emailToken(), now: NOW }),
    ).toBe('recorded')
    expect(rows[0]?.problemReportedAt).toBe(NOW.toISOString())
    const call = (update.mock.calls[0] as unknown[])[0] as Record<string, unknown>
    expect(call).toMatchObject({
      overrideAccess: true,
      data: { problemReportedAt: NOW.toISOString() },
    })
    expect(alertTeam).toHaveBeenCalledWith(payload, 7, 'guest-reported')
  })

  it('works at 23 h 59 m after the visit was confirmed and not at 24 h 01 m', async () => {
    const inside = fake([done({ visitConfirmedAt: ago(24 * HOUR - 60_000) })])
    expect(
      await reportProblem({
        reason: 'did-not-come',
        payload: inside.payload,
        token: emailToken(),
        now: NOW,
      }),
    ).toBe('recorded')
    const outside = fake([done({ visitConfirmedAt: ago(24 * HOUR + 60_000) })])
    expect(
      await reportProblem({
        reason: 'did-not-come',
        payload: outside.payload,
        token: emailToken(),
        now: NOW,
      }),
    ).toBe('closed')
    expect(outside.update).not.toHaveBeenCalled()
  })

  it('counts from the confirmation, so an auto-completed booking can be reported for 24 h after it', async () => {
    const { payload } = fake([
      done({
        visitConfirmedBy: 'auto',
        amountEnteredAt: ago(47 * HOUR),
        visitConfirmedAt: ago(HOUR),
      }),
    ])
    expect(
      await reportProblem({ reason: 'did-not-come', payload, token: emailToken(), now: NOW }),
    ).toBe('recorded')
  })

  it('answers "already" the second time and alerts the team once', async () => {
    const { payload } = fake([done()])
    expect(
      await reportProblem({ reason: 'did-not-come', payload, token: emailToken(), now: NOW }),
    ).toBe('recorded')
    expect(
      await reportProblem({ reason: 'did-not-come', payload, token: emailToken(), now: NOW }),
    ).toBe('already')
    expect(alertTeam).toHaveBeenCalledTimes(1)
  })

  it('is closed for a booking that is not completed or has no confirmation', async () => {
    for (const row of [
      done({ status: 'confirmed', visitConfirmedAt: null }),
      done({ visitConfirmedAt: null }),
      done({ status: 'no-show' }),
    ]) {
      const { payload, update } = fake([row])
      expect(
        await reportProblem({ reason: 'did-not-come', payload, token: emailToken(), now: NOW }),
      ).toBe('closed')
      expect(update).not.toHaveBeenCalled()
    }
  })

  it('is not-found for a bad or foreign-signed token and for a missing booking', async () => {
    const { payload, findByID } = fake([done()])
    expect(
      await reportProblem({ reason: 'did-not-come', payload, token: 'garbage', now: NOW }),
    ).toBe('not-found')
    expect(
      await reportProblem({
        reason: 'did-not-come',
        payload,
        token: '7.AAAAAAAAAAAAAAAAAAAAAAAA',
        now: NOW,
      }),
    ).toBe('not-found')
    expect(findByID).not.toHaveBeenCalled()
    expect(
      await reportProblem({ reason: 'did-not-come', payload, token: emailToken(99), now: NOW }),
    ).toBe('not-found')
  })

  it('takes the visit token from the scan screen only with the booking customer signed in', async () => {
    const row = done()
    const token = visitToken({ id: 7, amount: 40, amountEnteredAt: row.amountEnteredAt as string })
    const stranger = fake([row])
    expect(
      await reportProblem({
        reason: 'did-not-come',
        payload: stranger.payload,
        token,
        customerId: 6,
        now: NOW,
      }),
    ).toBe('not-found')
    expect(
      await reportProblem({ reason: 'did-not-come', payload: stranger.payload, token, now: NOW }),
    ).toBe('not-found')
    expect(stranger.update).not.toHaveBeenCalled()
    expect(
      await reportProblem({
        reason: 'did-not-come',
        payload: stranger.payload,
        token,
        customerId: 5,
        now: NOW,
      }),
    ).toBe('recorded')
  })

  it('reports a per-document refusal and does not alert or claim success', async () => {
    const { payload } = fake([done()], { errors: [{ message: 'guard said no' }] })
    await expect(
      reportProblem({ reason: 'did-not-come', payload, token: emailToken(), now: NOW }),
    ).rejects.toThrow()
    expect(alertTeam).not.toHaveBeenCalled()
    expect(reportError).toHaveBeenCalledTimes(1)
  })

  describe('the reason', () => {
    it('keeps "did not come" on the booking, with no amount', async () => {
      const { payload, rows } = fake([done()])
      expect(
        await reportProblem({ payload, token: emailToken(), reason: 'did-not-come', now: NOW }),
      ).toBe('recorded')
      expect(rows[0]).toMatchObject({ problemReason: 'did-not-come', problemAmount: null })
    })

    it('keeps "amount differs" with the amount the guest typed, to the cent', async () => {
      const { payload, rows } = fake([done()])
      expect(
        await reportProblem({
          payload,
          token: emailToken(),
          reason: 'amount-differs',
          amount: 25.456,
          now: NOW,
        }),
      ).toBe('recorded')
      expect(rows[0]).toMatchObject({ problemReason: 'amount-differs', problemAmount: 25.46 })
    })

    it.each([
      ['no reason', undefined, undefined],
      ['an unknown reason', 'rude staff', undefined],
      ['"amount differs" with no amount', 'amount-differs', undefined],
      ['"amount differs" with zero', 'amount-differs', 0],
      ['"amount differs" with a negative amount', 'amount-differs', -5],
      ['"amount differs" with a huge amount', 'amount-differs', 2_000_000],
      ['"amount differs" with the venue\'s own amount', 'amount-differs', 40],
    ])('refuses %s and writes nothing', async (_, reason, amount) => {
      const { payload, update } = fake([done()])
      expect(
        await reportProblem({
          payload,
          token: emailToken(),
          reason: reason as never,
          amount: amount as never,
          now: NOW,
        }),
      ).toBe('invalid')
      expect(update).not.toHaveBeenCalled()
      expect(alertTeam).not.toHaveBeenCalled()
    })

    it('takes "amount differs" on a nightlife package billed as booked, unscanned', async () => {
      const { payload, rows } = fake([
        done({ nightlife: { packageId: 'vip' }, price: { total: 450 }, amount: 450 }),
      ])
      expect(
        await reportProblem({
          payload,
          token: emailToken(),
          reason: 'amount-differs',
          amount: 300,
          now: NOW,
        }),
      ).toBe('recorded')
      expect(rows[0]).toMatchObject({ problemReason: 'amount-differs', problemAmount: 300 })
    })

    it.each([
      ['an ordinary bill', {}],
      ['a package billed as booked', { nightlife: { packageId: 'vip' }, price: { total: 40 } }],
    ])('after a scan takes the amount and refuses "did not come", on %s', async (_, over) => {
      const { payload, update, rows } = fake([done({ visitConfirmedBy: 'scan', ...over })])
      const report = (reason: string, amount?: number) =>
        reportProblem({ payload, token: emailToken(), reason, amount, now: NOW })
      expect(await report('did-not-come')).toBe('invalid')
      expect(update).not.toHaveBeenCalled()
      expect(await report('amount-differs', 30)).toBe('recorded')
      expect(rows[0]).toMatchObject({ problemReason: 'amount-differs', problemAmount: 30 })
    })

    it('still takes "did not come" on a nightlife package', async () => {
      const { payload } = fake([
        done({ nightlife: { packageId: 'vip' }, price: { total: 450 }, amount: 450 }),
      ])
      expect(
        await reportProblem({ payload, token: emailToken(), reason: 'did-not-come', now: NOW }),
      ).toBe('recorded')
    })
  })
})
