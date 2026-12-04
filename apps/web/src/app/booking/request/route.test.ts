import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock('payload', () => ({ getPayload: vi.fn() }))
vi.mock('../../../payload.config', () => ({ default: {} }))
vi.mock('../../../lib/rate-limit', () => ({
  RATE_LIMIT: { WRITE_PER_WINDOW: 20 },
  withRateLimit: (handler: (request: Request) => Promise<Response>) => handler,
}))
vi.mock('../../../lib/report', () => ({ reportError: vi.fn(async () => {}) }))
vi.mock('../../../lib/booking-service', () => ({ createBooking: vi.fn() }))
vi.mock('../../../lib/booking-email', () => ({
  sendBookingConfirmation: vi.fn(async () => true),
  notifyVenueOfBooking: vi.fn(async () => 1),
}))

const { POST } = await import('./route')
const { getPayload } = await import('payload')
const { createBooking } = await import('../../../lib/booking-service')
const { sendBookingConfirmation, notifyVenueOfBooking } = await import('../../../lib/booking-email')

/**
 * /booking/request and the price (Task 7): the server quotes; whatever price a
 * client sends is stripped before the booking service sees the request.
 */
const post = async (body: unknown) => {
  const response = await (POST as unknown as (request: Request) => Promise<Response>)(
    new Request('http://x/booking/request', { method: 'POST', body: JSON.stringify(body) }),
  )
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

const body = {
  business: 20,
  start: '2030-06-01T12:00:00.000Z',
  end: '2030-06-03T08:00:00.000Z',
  partySize: 2,
  packageId: 'wknd',
}

beforeEach(() => {
  vi.mocked(getPayload).mockResolvedValue({
    auth: vi.fn(async () => ({
      user: { id: 5, collection: 'customers', _verified: true, email: 'a@b.co', name: 'Sami' },
    })),
  } as never)
  vi.mocked(createBooking).mockReset()
  vi.mocked(sendBookingConfirmation).mockClear()
  vi.mocked(notifyVenueOfBooking).mockClear()
})

describe('POST /booking/request and the price', () => {
  it('strips a forged price, quote or total before the booking service', async () => {
    vi.mocked(createBooking).mockResolvedValue({
      ok: true,
      reference: 'REF00001',
      status: 'pending',
      bookingId: 1,
      businessId: 20,
      businessName: 'Beit Douma',
      total: 300,
    })
    const { status } = await post({
      ...body,
      price: { total: 1, currency: 'USD', nights: 2, lines: [{ label: 'cheap', amount: 1 }] },
      quote: { ok: true, total: 1 },
      total: 1,
    })
    expect(status).toBe(201)
    const request = vi.mocked(createBooking).mock.calls[0]![0].request as Record<string, unknown>
    expect(request).not.toHaveProperty('price')
    expect(request).not.toHaveProperty('quote')
    expect(request).not.toHaveProperty('total')
    expect(request.packageId).toBe('wknd')
  })

  it('puts the server total in both emails', async () => {
    vi.mocked(createBooking).mockResolvedValue({
      ok: true,
      reference: 'REF00001',
      status: 'pending',
      bookingId: 1,
      businessId: 20,
      businessName: 'Beit Douma',
      total: 300,
    })
    await post({ ...body, total: 1 })
    expect(vi.mocked(sendBookingConfirmation).mock.calls[0]![0]).toMatchObject({ total: 300 })
    expect(vi.mocked(notifyVenueOfBooking).mock.calls[0]![0]).toMatchObject({ total: 300 })
  })

  it('returns the stored total with the reference, and no price when none was stored', async () => {
    vi.mocked(createBooking).mockResolvedValue({
      ok: true,
      reference: 'REF00001',
      status: 'pending',
      bookingId: 1,
      businessId: 20,
      businessName: 'Beit Douma',
      total: 300,
    })
    const priced = await post(body)
    expect(priced.status).toBe(201)
    expect(priced.body).toEqual({
      ok: true,
      reference: 'REF00001',
      status: 'pending',
      email: 'a@b.co',
      price: { total: 300, currency: 'USD' },
    })
    vi.mocked(createBooking).mockResolvedValue({
      ok: true,
      reference: 'REF00002',
      status: 'confirmed',
      bookingId: 2,
      businessId: 20,
      businessName: 'Beit Douma',
    })
    const unpriced = await post(body)
    expect(unpriced.body).not.toHaveProperty('price')
    expect(unpriced.body).toMatchObject({ ok: true, reference: 'REF00002' })
  })

  it('answers an unpriceable request (an unknown package) with 400', async () => {
    vi.mocked(createBooking).mockResolvedValue({
      ok: false,
      code: 'invalid',
      message: 'That package is not offered here.',
    })
    const { status, body: answer } = await post(body)
    expect(status).toBe(400)
    expect(answer).toMatchObject({ ok: false, message: 'That package is not offered here.' })
  })
})

/** A restaurant's cancellation notice in the confirmation email (Task 7, B10). */
describe('POST /booking/request and the cancellation notice', () => {
  const table = {
    business: 7,
    start: '2030-06-01T17:00:00.000Z',
    partySize: 2,
  }

  it('passes the cut-off, start minus the notice, to the guest email', async () => {
    vi.mocked(createBooking).mockResolvedValue({
      ok: true,
      reference: 'REF00002',
      status: 'confirmed',
      bookingId: 2,
      businessId: 7,
      businessName: 'Em Sherif',
      start: '2030-06-01T17:00:00.000Z',
      end: '2030-06-01T19:00:00.000Z',
      cancelNoticeHours: 2,
    })
    await post(table)
    expect(vi.mocked(sendBookingConfirmation).mock.calls[0]![0]).toMatchObject({
      cancelUntil: new Date('2030-06-01T15:00:00.000Z'),
    })
  })

  // Task 12b: a hotel or guest-house outcome carries the stay wording through.
  it('passes the wording of a stay to the guest email', async () => {
    vi.mocked(createBooking).mockResolvedValue({
      ok: true,
      reference: 'REF00004',
      status: 'confirmed',
      bookingId: 4,
      businessId: 7,
      businessName: 'Beit Douma',
      start: '2030-06-01T12:00:00.000Z',
      end: '2030-06-03T08:00:00.000Z',
      cancelNoticeHours: 24,
      cancelWording: 'stay',
    })
    await post(table)
    expect(vi.mocked(sendBookingConfirmation).mock.calls[0]![0]).toMatchObject({
      cancelUntil: new Date('2030-05-31T12:00:00.000Z'),
      cancelWording: 'stay',
    })
  })

  it('passes none without a notice', async () => {
    vi.mocked(createBooking).mockResolvedValue({
      ok: true,
      reference: 'REF00003',
      status: 'confirmed',
      bookingId: 3,
      businessId: 7,
      businessName: 'Em Sherif',
      start: '2030-06-01T17:00:00.000Z',
      end: '2030-06-01T19:00:00.000Z',
    })
    await post(table)
    expect(vi.mocked(sendBookingConfirmation).mock.calls[0]![0]).not.toHaveProperty('cancelUntil')
  })
})

/**
 * Final review: a restaurant table's duration tag reaches the guest's
 * confirmation (PRD B3), and the venue's email shows it no end (PRD §7).
 * Hotels and guest houses: neither.
 */
describe('POST /booking/request and a restaurant table', () => {
  const table = { business: 7, start: '2030-06-01T17:00:00.000Z', partySize: 2 }

  it('passes the tag to the guest and marks the venue email as a table', async () => {
    vi.mocked(createBooking).mockResolvedValue({
      ok: true,
      reference: 'REF00005',
      status: 'confirmed',
      bookingId: 5,
      businessId: 7,
      businessName: 'Em Sherif',
      start: '2030-06-01T20:00:00.000Z',
      end: '2030-06-01T23:00:00.000Z',
      durationMode: 'open',
    })
    await post(table)
    expect(vi.mocked(sendBookingConfirmation).mock.calls[0]![0]).toMatchObject({
      heldFor: 'open',
    })
    expect(vi.mocked(notifyVenueOfBooking).mock.calls[0]![0]).toMatchObject({ restaurant: true })
  })

  it('passes neither for a stay', async () => {
    vi.mocked(createBooking).mockResolvedValue({
      ok: true,
      reference: 'REF00006',
      status: 'confirmed',
      bookingId: 6,
      businessId: 7,
      businessName: 'Beit Douma',
      start: '2030-06-01T12:00:00.000Z',
      end: '2030-06-03T08:00:00.000Z',
    })
    await post({ ...table, end: '2030-06-03T08:00:00.000Z' })
    expect(vi.mocked(sendBookingConfirmation).mock.calls[0]![0]).not.toHaveProperty('heldFor')
    expect(vi.mocked(notifyVenueOfBooking).mock.calls[0]![0]).toMatchObject({ restaurant: false })
  })
})

describe('POST /booking/request unexpected failure (Task 12, B8)', () => {
  it('reports the real cause when the service carries one', async () => {
    const { reportError } = await import('../../../lib/report')
    vi.mocked(reportError).mockClear()
    const cause = new Error('insert failed: relation missing')
    vi.mocked(createBooking).mockResolvedValue({
      ok: false,
      code: 'error',
      message: 'Could not book.',
      cause,
    })
    expect((await post(body)).status).toBe(500)
    expect(vi.mocked(reportError).mock.calls[0]![0]).toBe(cause)
  })
})
