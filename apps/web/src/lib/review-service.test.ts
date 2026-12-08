import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import { checkReviewEligibility, createReview } from './review-service'

/**
 * Who may review. The rule is the lead's: reviews exist only for bookable
 * services; the customer books, the business marks the visit completed, and only
 * then can that customer write a review for that listing, once.
 *
 * The fake payload evaluates the booking query the service builds, so a service
 * that asks the database for the wrong statuses fails here rather than passing
 * against a canned answer.
 */

interface BookingRow {
  id: number
  customer: number
  business: number
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed' | 'no-show'
  end: string
  guestAnswer?: 'came' | 'did-not-come' | null
}

const HOUR = 60 * 60 * 1000
const past = new Date(Date.now() - 24 * HOUR).toISOString()

type Clause = Record<string, Record<string, unknown>> & { and?: Clause[]; or?: Clause[] }

const matches = (row: Record<string, unknown>, where: Clause): boolean => {
  if (where.and) return where.and.every((w) => matches(row, w))
  if (where.or) return where.or.some((w) => matches(row, w))
  return Object.entries(where).every(([field, op]) => {
    const value = row[field]
    if ('equals' in op) return value === op.equals
    if ('less_than' in op) return String(value) < String(op.less_than)
    return false
  })
}

const SUBCATS = { restaurants: ['restaurants'], cafes: ['cafes'], nightlife: ['nightlife'] }

function setup(opts: {
  bookings?: BookingRow[]
  reviews?: Array<{ customer: number; business: number; booking?: number }>
  business?: Record<string, unknown> | null
}) {
  const created: Array<Record<string, unknown>> = []
  const business =
    opts.business === undefined
      ? {
          id: 10,
          _status: 'published',
          subcategories: SUBCATS.restaurants,
          booking: { enabled: true },
        }
      : opts.business
  const payload = {
    findByID: vi.fn(async () => {
      if (!business) throw new Error('not found')
      return business
    }),
    // Honours limit and page, as Payload does (default limit 10, page 1).
    find: vi.fn(
      async ({
        collection,
        where,
        limit = 10,
        page = 1,
      }: {
        collection: string
        where: Clause
        limit?: number
        page?: number
      }) => {
        const rows = (collection === 'bookings' ? opts.bookings : opts.reviews) ?? []
        const all = rows.filter((r) => matches(r as never, where))
        const docs = all.slice((page - 1) * limit, page * limit)
        const hasNextPage = page * limit < all.length
        return {
          docs,
          totalDocs: all.length,
          page,
          hasNextPage,
          nextPage: hasNextPage ? page + 1 : null,
        }
      },
    ),
    create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      created.push(data)
      return { id: 99 }
    }),
  } as unknown as Payload
  const run = (customerId = 5) =>
    createReview({
      payload,
      request: { business: 10, rating: 5, body: 'A really lovely evening.' },
      customerId,
      customerName: 'Rania Haddad',
    })
  const check = (customerId = 5) => checkReviewEligibility({ payload, businessId: 10, customerId })
  const failCreate = (error: unknown) => {
    ;(payload.create as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(error)
  }
  return { run, check, created, failCreate }
}

const booking = (over: Partial<BookingRow> = {}): BookingRow => ({
  id: 1,
  customer: 5,
  business: 10,
  status: 'completed',
  end: past,
  ...over,
})

describe('who may review a listing', () => {
  it('accepts the customer of a completed booking, as a pending review tied to that booking', async () => {
    const { run, created } = setup({ bookings: [booking()] })
    expect(await run()).toEqual({ ok: true, reviewId: 99 })
    expect(created[0]).toMatchObject({
      business: 10,
      customer: 5,
      booking: 1,
      status: 'pending',
      authorName: 'Rania H.',
    })
  })

  it('finds the eligible booking among many completed ones at the listing (past the first page)', async () => {
    // 25 completed bookings; the guest said they did not come to all but #23.
    const bookings: BookingRow[] = Array.from({ length: 25 }, (_, i) => ({
      id: i + 1,
      customer: 5,
      business: 10,
      status: 'completed',
      end: past,
      guestAnswer: i + 1 === 23 ? 'came' : 'did-not-come',
    }))
    const { run, created } = setup({ bookings })
    expect(await run()).toEqual({ ok: true, reviewId: 99 })
    expect(created[0]).toMatchObject({ booking: 23 })
  })

  it('still refuses with the reason when none of many completed bookings is eligible', async () => {
    const bookings: BookingRow[] = Array.from({ length: 25 }, (_, i) => ({
      id: i + 1,
      customer: 5,
      business: 10,
      status: 'completed',
      end: past,
      guestAnswer: 'did-not-come',
    }))
    const { run, created } = setup({ bookings })
    const outcome = await run()
    expect(outcome.ok).toBe(false)
    expect(created).toHaveLength(0)
  })

  it('refuses a customer with no booking at that listing', async () => {
    const { run } = setup({ bookings: [] })
    expect(await run()).toEqual({ ok: false, code: 'not-eligible' })
  })

  it('refuses a different customer than the one who booked', async () => {
    const { run } = setup({ bookings: [booking({ customer: 6 })] })
    expect(await run(5)).toEqual({ ok: false, code: 'not-eligible' })
  })

  it('refuses a completed booking at a different listing', async () => {
    const { run } = setup({ bookings: [booking({ business: 11 })] })
    expect(await run()).toEqual({ ok: false, code: 'not-eligible' })
  })

  it.each(['pending', 'cancelled', 'no-show'] as const)('refuses a %s booking', async (status) => {
    const { run } = setup({ bookings: [booking({ status })] })
    expect(await run()).toEqual({ ok: false, code: 'not-eligible' })
  })

  // Only the business saying the guest came makes a visit; a confirmed booking
  // whose time has passed is not enough on its own.
  it('refuses a confirmed booking even when its time has passed', async () => {
    const { run } = setup({ bookings: [booking({ status: 'confirmed' })] })
    expect(await run()).toEqual({ ok: false, code: 'not-eligible' })
  })

  it('refuses a booking the guest said they did not attend', async () => {
    const { run } = setup({ bookings: [booking({ guestAnswer: 'did-not-come' })] })
    expect(await run()).toEqual({ ok: false, code: 'not-eligible' })
  })

  it('accepts when the guest confirmed they came', async () => {
    const { run } = setup({ bookings: [booking({ guestAnswer: 'came' })] })
    expect((await run()).ok).toBe(true)
  })

  it('refuses a second review for the same booking', async () => {
    const { run, created } = setup({
      bookings: [booking()],
      reviews: [{ customer: 5, business: 10, booking: 1 }],
    })
    expect(await run()).toEqual({ ok: false, code: 'already-reviewed' })
    expect(created).toHaveLength(0)
  })

  it('treats a draft listing as not found', async () => {
    const { run } = setup({
      bookings: [booking()],
      business: {
        id: 10,
        _status: 'draft',
        subcategories: SUBCATS.restaurants,
        booking: { enabled: true },
      },
    })
    expect(await run()).toEqual({ ok: false, code: 'not-found' })
  })
})

describe('bookable kinds', () => {
  it.each([
    ['a hotel', ['hotels']],
    ['a guest house', ['getaways']],
    ['a listing with one bookable and one non-bookable kind', ['cafes', 'restaurants']],
  ])('allows %s', async (_label, subcategories) => {
    const { run } = setup({
      bookings: [booking()],
      business: { id: 10, _status: 'published', subcategories, booking: { enabled: true } },
    })
    expect((await run()).ok).toBe(true)
  })
})

describe('walk-in listings (no booking) are open to any signed-in customer (Task 12c)', () => {
  const walkIn = (booking?: unknown) => ({
    id: 10,
    _status: 'published',
    subcategories: SUBCATS.cafes,
    ...(booking === undefined ? {} : { booking }),
  })

  it.each([
    ['enabled false', { enabled: false }],
    ['enabled null', { enabled: null }],
    ['an empty booking group', {}],
    ['booking null', null],
    ['no booking field at all', undefined],
  ])('lets a customer with no booking review (%s), stored without a booking', async (_l, bk) => {
    const { run, check, created } = setup({ bookings: [], business: walkIn(bk) })
    expect(await check()).toEqual({ ok: true })
    expect(await run()).toEqual({ ok: true, reviewId: 99 })
    expect(created[0]).toMatchObject({ business: 10, customer: 5, status: 'pending' })
    expect('booking' in created[0]!).toBe(false)
  })

  it('applies to every kind, a hotel and a guest house too, when booking is off', async () => {
    for (const subcategories of [['hotels'], ['getaways'], ['restaurants']]) {
      const { check } = setup({
        bookings: [],
        business: { id: 10, _status: 'published', subcategories, booking: { enabled: false } },
      })
      expect(await check()).toEqual({ ok: true })
    }
  })

  it('allows only one review per customer: the second is already-reviewed', async () => {
    const { run, check } = setup({
      bookings: [],
      reviews: [{ customer: 5, business: 10 }],
      business: walkIn({ enabled: false }),
    })
    expect(await check()).toEqual({ ok: false, code: 'already-reviewed' })
    expect(await run()).toEqual({ ok: false, code: 'already-reviewed' })
  })

  it('the database unique guard still answers a race with already-reviewed', async () => {
    const { run, failCreate } = setup({ bookings: [], business: walkIn({ enabled: false }) })
    failCreate(Object.assign(new Error('duplicate key'), { code: '23505' }))
    expect(await run()).toEqual({ ok: false, code: 'already-reviewed' })
  })

  it('another customer is unaffected by the first one reviewing', async () => {
    const { check } = setup({
      bookings: [],
      reviews: [{ customer: 6, business: 10 }],
      business: walkIn({ enabled: false }),
    })
    expect(await check(5)).toEqual({ ok: true })
  })

  it('a draft walk-in listing is still not found', async () => {
    const { run } = setup({
      bookings: [],
      business: { ...walkIn({ enabled: false }), _status: 'draft' },
    })
    expect(await run()).toEqual({ ok: false, code: 'not-found' })
  })
})

describe('listings with booking on still need a completed booking', () => {
  const on = {
    id: 10,
    _status: 'published',
    subcategories: SUBCATS.restaurants,
    booking: { enabled: true },
  }

  it('no booking at all: not eligible, nothing written', async () => {
    const { run, check, created } = setup({ bookings: [], business: on })
    expect(await check()).toEqual({ ok: false, code: 'not-eligible' })
    expect(await run()).toEqual({ ok: false, code: 'not-eligible' })
    expect(created).toHaveLength(0)
  })

  it('a pending or confirmed booking does not count', async () => {
    const { run } = setup({ bookings: [booking({ status: 'confirmed' })], business: on })
    expect(await run()).toEqual({ ok: false, code: 'not-eligible' })
  })

  it('a completed booking is eligible and is stored with that booking', async () => {
    const { run, created } = setup({ bookings: [booking()], business: on })
    expect(await run()).toEqual({ ok: true, reviewId: 99 })
    expect(created[0]).toMatchObject({ booking: 1 })
  })

  it('a listing that turned booking on later: a past reviewer stays already-reviewed, a new guest needs a booking', async () => {
    const { check } = setup({
      bookings: [],
      reviews: [{ customer: 5, business: 10 }],
      business: on,
    })
    expect(await check(5)).toEqual({ ok: false, code: 'already-reviewed' })
    expect(await check(7)).toEqual({ ok: false, code: 'not-eligible' })
  })
})

describe('booking on for a kind that cannot take bookings counts as walk-in', () => {
  it.each(['cafes', 'pools', 'nightlife', 'historic-sites', 'festivals', 'malls', 'gyms'])(
    'a %s listing with a stale booking.enabled is open to one review, stored without a booking',
    async (slug) => {
      const { run, created } = setup({
        bookings: [],
        business: {
          id: 10,
          _status: 'published',
          subcategories: [slug],
          booking: { enabled: true },
        },
      })
      expect(await run()).toEqual({ ok: true, reviewId: 99 })
      expect('booking' in created[0]!).toBe(false)
    },
  )

  it('a bookable kind with booking on still needs a completed booking', async () => {
    const { run } = setup({
      bookings: [],
      business: {
        id: 10,
        _status: 'published',
        subcategories: ['hotels'],
        booking: { enabled: true },
      },
    })
    expect(await run()).toEqual({ ok: false, code: 'not-eligible' })
  })
})

describe('a past reviewer on a listing that turned booking on', () => {
  it('whose only bookings are did-not-come is already-reviewed, not not-eligible', async () => {
    const { check } = setup({
      bookings: [booking({ guestAnswer: 'did-not-come' })],
      reviews: [{ customer: 5, business: 10 }],
    })
    expect(await check()).toEqual({ ok: false, code: 'already-reviewed' })
  })
})

describe('an unexpected create failure keeps its cause (Task 12, B8)', () => {
  it('returns the original error object so the route can report the real stack', async () => {
    const { run, failCreate } = setup({ bookings: [booking()] })
    const original = new Error('connection terminated unexpectedly')
    failCreate(original)
    const outcome = await run()
    expect(outcome).toMatchObject({ ok: false, code: 'error' })
    expect((outcome as { cause?: unknown }).cause).toBe(original)
  })

  it('a unique violation is still the quiet already-reviewed answer, without a cause', async () => {
    const { run, failCreate } = setup({ bookings: [booking()] })
    failCreate(Object.assign(new Error('duplicate key'), { code: '23505' }))
    expect(await run()).toEqual({ ok: false, code: 'already-reviewed' })
  })
})

describe('checkReviewEligibility: what the listing page asks before showing the form', () => {
  it('is ok for a customer with a completed booking, and writes nothing', async () => {
    const { check, created } = setup({ bookings: [booking()] })
    expect(await check()).toEqual({ ok: true })
    expect(created).toHaveLength(0)
  })

  it.each([
    ['a hotel', ['hotels']],
    ['a guest house', ['getaways']],
  ])('is unchanged for %s: eligible with a completed booking', async (_l, subcategories) => {
    const { check } = setup({
      bookings: [booking()],
      business: { id: 10, _status: 'published', subcategories, booking: { enabled: true } },
    })
    expect(await check()).toEqual({ ok: true })
  })

  it('says not-eligible without a completed booking (a pending or confirmed one does not count)', async () => {
    expect(await setup({ bookings: [] }).check()).toEqual({ ok: false, code: 'not-eligible' })
    expect(await setup({ bookings: [booking({ status: 'confirmed' })] }).check()).toEqual({
      ok: false,
      code: 'not-eligible',
    })
  })

  it('says already-reviewed once the customer has reviewed', async () => {
    const { check } = setup({
      bookings: [booking()],
      reviews: [{ customer: 5, business: 10, booking: 1 }],
    })
    expect(await check()).toEqual({ ok: false, code: 'already-reviewed' })
  })

  it('says not-found for a draft listing', async () => {
    const { check } = setup({
      bookings: [booking()],
      business: {
        id: 10,
        _status: 'draft',
        subcategories: ['restaurants'],
        booking: { enabled: true },
      },
    })
    expect(await check()).toEqual({ ok: false, code: 'not-found' })
  })
})
