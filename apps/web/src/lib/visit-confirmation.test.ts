import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./visit-email', () => ({ sendVisitEmail: vi.fn(async () => {}) }))
vi.mock('./report', () => ({ reportError: vi.fn(async () => {}) }))

const { sendVisitEmail } = await import('./visit-email')
const { reportError } = await import('./report')
const { attendanceToken, bookingIdFromToken } = await import('./attendance')
const { confirmVisit, readVisitToken, reportProblem, visitConfirmUrl, visitQrUrl, visitToken } =
  await import('./visit-confirmation')

const ENTERED = '2030-06-01T20:00:00.000Z'
const NOW = new Date('2030-06-01T21:00:00.000Z')

describe('the visit token', () => {
  const booking = { id: 12, amount: 42.5, amountEnteredAt: ENTERED }

  it('round-trips the booking, the cents and the instant', () => {
    expect(readVisitToken(visitToken(booking))).toEqual({
      id: 12,
      cents: 4250,
      enteredAt: new Date(ENTERED).getTime(),
    })
  })

  it('refuses a tampered id, amount or instant', () => {
    const [id, cents, at, mac] = visitToken(booking).split('.')
    expect(readVisitToken(`13.${cents}.${at}.${mac}`)).toBeNull()
    expect(readVisitToken(`${id}.100.${at}.${mac}`)).toBeNull()
    expect(readVisitToken(`${id}.${cents}.${Number(at) + 1}.${mac}`)).toBeNull()
  })

  it('refuses anything that is not ours', () => {
    for (const bad of ['', '12', 'a.b.c.d', '12.4250.1.short', '12.-5.1.x']) {
      expect(readVisitToken(bad)).toBeNull()
    }
  })

  it('is not interchangeable with an attendance token, in either direction', () => {
    expect(readVisitToken(attendanceToken(12))).toBeNull()
    expect(bookingIdFromToken(visitToken(booking))).toBeNull()
  })

  it('differs when the amount or its instant changes', () => {
    expect(visitToken({ ...booking, amount: 43 })).not.toBe(visitToken(booking))
    expect(visitToken({ ...booking, amountEnteredAt: '2030-06-01T20:00:01.000Z' })).not.toBe(
      visitToken(booking),
    )
  })

  it('builds a locale-prefixed address', () => {
    const t = visitToken(booking)
    expect(visitConfirmUrl(t, 'en').endsWith(`/confirm/${t}`)).toBe(true)
    expect(visitConfirmUrl(t, 'en').includes('/en/')).toBe(false)
    expect(visitConfirmUrl(t, 'ar').endsWith(`/ar/confirm/${t}`)).toBe(true)
  })
})

describe('the QR the owner dashboard shows', () => {
  const row = { id: 12, amount: 42.5, amountEnteredAt: ENTERED, locale: 'fr' }

  it('is exactly visitConfirmUrl(visitToken(row)), and the scan reads back the stored facts', () => {
    const url = visitQrUrl(row, 'en')!
    const token = visitToken({ id: 12, amount: 42.5, amountEnteredAt: ENTERED })
    expect(url).toBe(visitConfirmUrl(token, 'fr'))
    expect(readVisitToken(url.slice(url.lastIndexOf('/') + 1))).toEqual({
      id: 12,
      cents: 4250,
      enteredAt: new Date(ENTERED).getTime(),
    })
  })

  it("uses the booking's language, falling back to the page's when it has none or an unknown one", () => {
    expect(visitQrUrl(row, 'ar')).toContain('/fr/confirm/')
    expect(visitQrUrl({ ...row, locale: null }, 'ar')).toContain('/ar/confirm/')
    expect(visitQrUrl({ ...row, locale: 'xx' }, 'ar')).toContain('/ar/confirm/')
  })

  it('is null without a bill or its entry instant', () => {
    expect(visitQrUrl({ ...row, amount: null }, 'en')).toBeNull()
    expect(visitQrUrl({ ...row, amountEnteredAt: null }, 'en')).toBeNull()
  })
})

type Row = Record<string, unknown>
const awaiting = (): Row => ({
  id: 12,
  customer: 5,
  business: { id: 3, name: 'Beit Douma' },
  status: 'confirmed',
  end: '2030-06-01T19:00:00.000Z',
  amount: 42.5,
  amountEnteredAt: ENTERED,
  visitConfirmedAt: null,
})

function fake(row: Row | null, updated = 1, errors: { message: string }[] = [], rereadRow?: Row) {
  const update = vi.fn(async () => ({
    docs: Array.from({ length: updated }, () => ({ id: 12 })),
    errors,
  }))
  let reads = 0
  const findByID = vi.fn(async () => {
    if (!row) throw Object.assign(new Error('nope'), { status: 404 })
    reads += 1
    return reads > 1 && rereadRow ? rereadRow : row
  })
  return { payload: { findByID, update } as never, update, findByID }
}

const tokenOf = (row: Row) =>
  visitToken({
    id: row.id as number,
    amount: row.amount as number,
    amountEnteredAt: row.amountEnteredAt as string,
  })

beforeEach(() => {
  vi.mocked(sendVisitEmail).mockClear()
  vi.mocked(reportError).mockClear()
})

describe('confirmVisit', () => {
  it('records the visit for the booking owner with one guarded write of the five fields', async () => {
    const row = awaiting()
    const { payload, update } = fake(row)
    const result = await confirmVisit({ payload, token: tokenOf(row), customerId: 5, now: NOW })
    expect(result).toEqual({
      ok: true,
      amount: 42.5,
      businessName: 'Beit Douma',
      already: false,
      fixedBill: false,
      billChange: null,
    })
    expect(update).toHaveBeenCalledTimes(1)
    const call = (update.mock.calls[0] as unknown[])[0] as Record<string, unknown>
    expect(call).toMatchObject({
      collection: 'bookings',
      overrideAccess: true,
      context: { visitConfirmed: true },
      data: {
        status: 'completed',
        visitConfirmedAt: NOW.toISOString(),
        visitConfirmedBy: 'scan',
        guestAnswer: 'came',
        guestAnsweredAt: NOW.toISOString(),
      },
      where: {
        and: [
          { id: { equals: 12 } },
          { status: { equals: 'confirmed' } },
          { visitConfirmedAt: { exists: false } },
        ],
      },
    })
    expect(sendVisitEmail).toHaveBeenCalledWith(payload, 12, 'recorded')
  })

  it('answers already, writes nothing and sends nothing on a second scan', async () => {
    const row = {
      ...awaiting(),
      status: 'completed',
      visitConfirmedAt: NOW.toISOString(),
      visitConfirmedBy: 'scan',
    }
    const { payload, update } = fake(row)
    const result = await confirmVisit({ payload, token: tokenOf(row), customerId: 5, now: NOW })
    expect(result).toEqual({
      ok: true,
      amount: 42.5,
      businessName: 'Beit Douma',
      already: true,
      fixedBill: false,
      billChange: null,
    })
    expect(update).not.toHaveBeenCalled()
    expect(sendVisitEmail).not.toHaveBeenCalled()
  })

  it("treats a lost race as already only when the re-read shows this customer's scan", async () => {
    const row = awaiting()
    const scanned = {
      ...row,
      status: 'completed',
      visitConfirmedAt: ENTERED,
      visitConfirmedBy: 'scan',
    }
    const { payload } = fake(row, 0, [], scanned)
    const result = await confirmVisit({ payload, token: tokenOf(row), customerId: 5, now: NOW })
    expect(result).toMatchObject({ ok: true, already: true })
    expect(sendVisitEmail).not.toHaveBeenCalled()
  })

  it('is a failure, not already, when nothing matched and the re-read shows no scan', async () => {
    const row = awaiting()
    const { payload } = fake(row, 0, [])
    expect(await confirmVisit({ payload, token: tokenOf(row), customerId: 5, now: NOW })).toEqual({
      ok: false,
      code: 'error',
    })
    expect(sendVisitEmail).not.toHaveBeenCalled()
  })

  it('answers already, silently, when the refusal is the other scan of a simultaneous pair', async () => {
    const row = awaiting()
    const scanned = {
      ...row,
      status: 'completed',
      visitConfirmedAt: ENTERED,
      visitConfirmedBy: 'scan',
    }
    const { payload } = fake(
      row,
      0,
      [{ message: 'This booking was changed a moment ago' }],
      scanned,
    )
    const result = await confirmVisit({ payload, token: tokenOf(row), customerId: 5, now: NOW })
    expect(result).toMatchObject({ ok: true, already: true })
    expect(reportError).not.toHaveBeenCalled()
    expect(sendVisitEmail).not.toHaveBeenCalled()
  })

  it('answers not-awaiting, silently, when the refusal came from the 24 h job completing it', async () => {
    const row = awaiting()
    const auto = {
      ...row,
      status: 'completed',
      visitConfirmedAt: ENTERED,
      visitConfirmedBy: 'auto',
    }
    const { payload } = fake(row, 0, [{ message: 'changed' }], auto)
    expect(await confirmVisit({ payload, token: tokenOf(row), customerId: 5, now: NOW })).toEqual({
      ok: false,
      code: 'not-awaiting',
    })
    expect(reportError).not.toHaveBeenCalled()
  })

  it('is a failure, reported, when the write returns per-document errors', async () => {
    const row = awaiting()
    const { payload } = fake(row, 0, [{ message: 'x' }])
    expect(await confirmVisit({ payload, token: tokenOf(row), customerId: 5, now: NOW })).toEqual({
      ok: false,
      code: 'error',
    })
    expect(sendVisitEmail).not.toHaveBeenCalled()
    expect(reportError).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(vi.mocked(reportError).mock.calls)).not.toContain(tokenOf(row))
  })

  it('reports a database error on load and answers error, not invalid', async () => {
    const payload = {
      findByID: vi.fn(async () => {
        throw new Error('connection lost')
      }),
      update: vi.fn(),
    } as never
    expect(
      await confirmVisit({ payload, token: tokenOf(awaiting()), customerId: 5, now: NOW }),
    ).toEqual({ ok: false, code: 'error' })
    expect(reportError).toHaveBeenCalledTimes(1)
  })

  it('refuses another customer and writes nothing', async () => {
    const row = awaiting()
    const { payload, update } = fake(row)
    const result = await confirmVisit({ payload, token: tokenOf(row), customerId: 6, now: NOW })
    expect(result).toEqual({ ok: false, code: 'not-yours' })
    expect(update).not.toHaveBeenCalled()
    expect(sendVisitEmail).not.toHaveBeenCalled()
  })

  it('reads a populated customer too', async () => {
    const row = { ...awaiting(), customer: { id: 5 } }
    const { payload } = fake(row)
    const result = await confirmVisit({ payload, token: tokenOf(row), customerId: 5, now: NOW })
    expect(result).toMatchObject({ ok: true })
  })

  it('refuses a bad token', async () => {
    const { payload, update, findByID } = fake(awaiting())
    expect(await confirmVisit({ payload, token: 'junk', customerId: 5, now: NOW })).toEqual({
      ok: false,
      code: 'invalid',
    })
    expect(findByID).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })

  it('refuses a token for a booking that does not exist', async () => {
    const { payload } = fake(null)
    const result = await confirmVisit({
      payload,
      token: tokenOf(awaiting()),
      customerId: 5,
      now: NOW,
    })
    expect(result).toEqual({ ok: false, code: 'invalid' })
  })

  it('refuses the old code once the amount changed, and the new one works', async () => {
    const old = awaiting()
    const changedAmount = { ...old, amount: 50, amountEnteredAt: '2030-06-01T20:30:00.000Z' }
    const { payload, update } = fake(changedAmount)
    expect(await confirmVisit({ payload, token: tokenOf(old), customerId: 5, now: NOW })).toEqual({
      ok: false,
      code: 'stale',
    })
    expect(update).not.toHaveBeenCalled()
    expect(
      await confirmVisit({ payload, token: tokenOf(changedAmount), customerId: 5, now: NOW }),
    ).toMatchObject({ ok: true, amount: 50 })
  })

  it('refuses the old code when only the entry instant changed', async () => {
    const old = awaiting()
    const { payload } = fake({ ...old, amountEnteredAt: '2030-06-01T20:30:00.000Z' })
    expect(await confirmVisit({ payload, token: tokenOf(old), customerId: 5, now: NOW })).toEqual({
      ok: false,
      code: 'stale',
    })
  })

  it.each([
    ['pending', { status: 'pending' }],
    ['cancelled', { status: 'cancelled' }],
    ['no-show', { status: 'no-show' }],
    [
      'auto-completed',
      { status: 'completed', visitConfirmedAt: ENTERED, visitConfirmedBy: 'auto' },
    ],
  ])('is not awaiting a scan when %s', async (_name, patch) => {
    const row = { ...awaiting(), ...patch }
    const { payload, update } = fake(row)
    expect(await confirmVisit({ payload, token: tokenOf(row), customerId: 5, now: NOW })).toEqual({
      ok: false,
      code: 'not-awaiting',
    })
    expect(update).not.toHaveBeenCalled()
  })

  it.each([
    ['missing', undefined],
    ['zero', 0],
    ['negative', -5],
  ])('is not awaiting a scan when the amount is %s', async (_name, amount) => {
    const row = { ...awaiting(), amount }
    // A validly signed token for whatever amount the row held when it was issued.
    const token = visitToken({ id: 12, amount: amount ?? 0, amountEnteredAt: ENTERED })
    const { payload, update } = fake(row)
    expect(await confirmVisit({ payload, token, customerId: 5, now: NOW })).toEqual({
      ok: false,
      code: 'not-awaiting',
    })
    expect(update).not.toHaveBeenCalled()
  })
})

describe('a nightlife package billed at another figure', () => {
  const packaged = (over: Row = {}): Row => ({
    ...awaiting(),
    nightlife: { packageId: 'open' },
    price: { total: 145 },
    amount: 60,
    billChangeReason: 'no-package',
    ...over,
  })
  const scan = (row: Row) =>
    confirmVisit({ payload: fake(row).payload, token: tokenOf(row), customerId: 5, now: NOW })
  const dispute = async (row: Row) => {
    const { payload, update } = fake(row)
    const outcome = await reportProblem({
      payload,
      token: attendanceToken(12),
      reason: 'amount-differs',
      amount: 50,
      now: NOW,
    })
    return { outcome, writes: update.mock.calls.length }
  }
  const completed = { status: 'completed', visitConfirmedAt: ENTERED, visitConfirmedBy: 'scan' }

  it('tells the guest the booked price and the reason', async () => {
    expect(await scan(packaged())).toMatchObject({
      amount: 60,
      fixedBill: false,
      billChange: { booked: 145, reason: 'no-package', note: null },
    })
    expect(await scan(packaged({ amount: 145, billChangeReason: null }))).toMatchObject({
      fixedBill: true,
      billChange: null,
    })
  })

  it('lets the guest dispute the changed amount, not the booked one', async () => {
    expect(await dispute(packaged(completed))).toEqual({ outcome: 'recorded', writes: 1 })
    expect(await dispute(packaged({ ...completed, amount: 145 }))).toEqual({
      outcome: 'invalid',
      writes: 0,
    })
  })
})
