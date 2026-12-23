import { describe, expect, it } from 'vitest'
import { bookingRequestSchema } from './booking-request'
import {
  cancelDeadline,
  cancelNoticeFor,
  cancelNoticeWording,
  customerMayCancel,
  isRestaurantListing,
  isServiceListing,
  ownerVisitMoves,
  restaurantInterval,
} from './restaurant-booking'

/**
 * Which listings the restaurant booking settings apply to: the same listings
 * that may have seating areas (core/seating canHaveSeatingAreas).
 */
describe('isRestaurantListing', () => {
  it('is true for a restaurant', () => {
    expect(isRestaurantListing(['restaurants'])).toBe(true)
  })

  it('is false for other kinds of place', () => {
    expect(isRestaurantListing(['hotels'])).toBe(false)
    expect(isRestaurantListing(['getaways'])).toBe(false)
    expect(isRestaurantListing([])).toBe(false)
  })
})

describe('restaurantInterval', () => {
  const d = (iso: string) => new Date(iso)
  const evening = [{ opens: d('2027-03-01T19:00:00Z'), closes: d('2027-03-01T23:00:00Z') }]

  it("gives start + 2 hours in '2h' mode", () => {
    const r = restaurantInterval({
      start: d('2027-03-01T20:00:00Z'),
      sessions: evening,
      mode: '2h',
    })
    expect(r).toEqual({ start: d('2027-03-01T20:00:00Z'), end: d('2027-03-01T22:00:00Z') })
  })

  it("gives the session close in 'open' mode", () => {
    const r = restaurantInterval({
      start: d('2027-03-01T20:00:00Z'),
      sessions: evening,
      mode: 'open',
    })
    expect(r?.end).toEqual(d('2027-03-01T23:00:00Z'))
  })

  it('treats a missing mode as 2h', () => {
    for (const mode of [null, undefined]) {
      const r = restaurantInterval({ start: d('2027-03-01T20:00:00Z'), sessions: evening, mode })
      expect(r?.end).toEqual(d('2027-03-01T22:00:00Z'))
    }
  })

  it('is null between sessions, and at the closing instant', () => {
    expect(
      restaurantInterval({ start: d('2027-03-01T16:30:00Z'), sessions: evening, mode: '2h' }),
    ).toBeNull()
    expect(
      restaurantInterval({ start: d('2027-03-01T23:00:00Z'), sessions: evening, mode: 'open' }),
    ).toBeNull()
  })

  it('follows a session that crosses midnight', () => {
    const late = [{ opens: d('2027-03-01T19:00:00Z'), closes: d('2027-03-02T02:00:00Z') }]
    const r = restaurantInterval({ start: d('2027-03-02T00:30:00Z'), sessions: late, mode: 'open' })
    expect(r?.end).toEqual(d('2027-03-02T02:00:00Z'))
  })
})

describe('bookingRequestSchema without end', () => {
  it('parses a request with no end', () => {
    const r = bookingRequestSchema.safeParse({
      business: '7',
      start: '2027-03-01T20:00:00.000Z',
      partySize: 2,
    })
    expect(r.success).toBe(true)
  })
})

const at0 = (iso: string) => new Date(iso)

/**
 * The cancellation notice period (Task 7, B10). Notice 2 h, an accepted
 * booking at 19:00 Beirut (17:00 UTC in winter): the guest may cancel at
 * 16:59 and not at 17:01; a pending request may be cancelled at 18:59.
 */
describe('customerMayCancel', () => {
  const start = at0('2027-03-01T17:00:00Z') // 19:00 in Beirut
  const end = at0('2027-03-01T19:00:00Z')
  const at = (iso: string) => at0(iso)
  const may = (
    status: Parameters<typeof customerMayCancel>[0]['status'],
    now: Date,
    ...notice: [number | null | undefined] | []
  ) => customerMayCancel({ status, start, end, noticeHours: notice.length ? notice[0] : 2, now })

  it('lets a guest cancel an accepted booking before the notice period (16:59)', () => {
    expect(may('confirmed', at('2027-03-01T14:59:00Z'))).toBe(true)
  })

  it('refuses an accepted booking inside the notice period (17:01)', () => {
    expect(may('confirmed', at('2027-03-01T15:01:00Z'))).toBe(false)
  })

  it('refuses exactly at the cut-off (17:00): "until", not "until and including"', () => {
    expect(may('confirmed', at('2027-03-01T15:00:00Z'))).toBe(false)
  })

  it('refuses an accepted booking after its start, whatever the notice', () => {
    expect(may('confirmed', at('2027-03-01T17:30:00Z'))).toBe(false)
  })

  it('lets a pending request be cancelled at 18:59: the notice does not apply', () => {
    expect(may('pending', at('2027-03-01T16:59:00Z'))).toBe(true)
    expect(may('pending', at('2027-03-01T18:59:00Z'))).toBe(true)
  })

  it('refuses a pending request once it has ended, as today', () => {
    expect(may('pending', at('2027-03-01T19:00:00Z'))).toBe(false)
  })

  it('with notice 0 or empty behaves as today: until the end', () => {
    for (const notice of [0, null, undefined]) {
      expect(may('confirmed', at('2027-03-01T16:59:00Z'), notice)).toBe(true)
      expect(may('confirmed', at('2027-03-01T18:59:00Z'), notice)).toBe(true)
      expect(may('confirmed', at('2027-03-01T19:00:00Z'), notice)).toBe(false)
    }
  })

  it('treats a negative or unreadable notice as none', () => {
    expect(may('confirmed', at('2027-03-01T16:30:00Z'), -2)).toBe(true)
    expect(may('confirmed', at('2027-03-01T16:30:00Z'), Number.NaN)).toBe(true)
  })

  /**
   * Counted from the start even when the owner accepted late: accepted at
   * 18:00 for 19:00 with notice 2, the guest cannot cancel.
   */
  it('counts from the start even when the booking was accepted late', () => {
    expect(may('confirmed', at('2027-03-01T16:00:00Z'))).toBe(false)
  })

  it('never lets a guest cancel a finished booking', () => {
    for (const status of ['cancelled', 'completed', 'no-show'] as const) {
      expect(may(status, at('2027-02-01T12:00:00Z'))).toBe(false)
      expect(may(status, at('2027-02-01T12:00:00Z'), null)).toBe(false)
    }
  })

  it('fails closed on an unreadable start when a notice is set', () => {
    expect(
      customerMayCancel({
        status: 'confirmed',
        start: new Date(Number.NaN),
        end,
        noticeHours: 2,
        now: at('2027-02-01T12:00:00Z'),
      }),
    ).toBe(false)
  })

  it('takes part hours', () => {
    expect(may('confirmed', at('2027-03-01T16:29:00Z'), 0.5)).toBe(true)
    expect(may('confirmed', at('2027-03-01T16:31:00Z'), 0.5)).toBe(false)
  })
})

/**
 * Task 12b (lead decision): the notice applies to the three services Vardenia
 * runs today - restaurants, hotels and guest houses - and to every booking at
 * them, room lines included. Every other kind keeps no notice.
 */
describe('isServiceListing', () => {
  it('is true for a restaurant, a hotel and a guest house', () => {
    expect(isServiceListing(['restaurants'])).toBe(true)
    expect(isServiceListing(['hotels'])).toBe(true)
    expect(isServiceListing(['getaways'])).toBe(true)
    expect(isServiceListing(['getaways', 'restaurants'])).toBe(true)
    expect(isServiceListing(['hotels', 'restaurants'])).toBe(true)
  })

  it('is false for every other kind, bookable or not', () => {
    for (const kind of ['guided-tours', 'activities', 'car-rental', 'private-drivers', 'cafes']) {
      expect(isServiceListing([kind]), kind).toBe(false)
    }
    expect(isServiceListing([])).toBe(false)
    expect(isServiceListing([null, undefined])).toBe(false)
  })
})

describe('cancelNoticeFor', () => {
  it('is the hours for a restaurant', () => {
    expect(cancelNoticeFor({ subcategories: ['restaurants'], noticeHours: 2 })).toBe(2)
  })

  it('is null when empty or 0', () => {
    for (const noticeHours of [0, null, undefined, '', 'x', -1]) {
      for (const kind of ['restaurants', 'hotels', 'getaways']) {
        expect(cancelNoticeFor({ subcategories: [kind], noticeHours }), kind).toBeNull()
      }
    }
  })

  // Flipped in Task 12b: hotels and guest houses were null (restaurant-only).
  it('is the hours for a hotel and a guest house too', () => {
    expect(cancelNoticeFor({ subcategories: ['hotels'], noticeHours: 2 })).toBe(2)
    expect(cancelNoticeFor({ subcategories: ['getaways'], noticeHours: 24 })).toBe(24)
    expect(cancelNoticeFor({ subcategories: ['getaways', 'restaurants'], noticeHours: 2 })).toBe(2)
    expect(cancelNoticeFor({ subcategories: ['hotels', 'restaurants'], noticeHours: 2 })).toBe(2)
  })

  it('is the hours for a nightlife venue (23 December 2026)', () => {
    expect(cancelNoticeFor({ subcategories: ['nightlife'], noticeHours: 1 })).toBe(1)
    expect(cancelNoticeFor({ subcategories: ['nightlife'], noticeHours: null })).toBeNull()
  })

  it('is null for any other kind, whatever is stored', () => {
    expect(cancelNoticeFor({ subcategories: ['guided-tours'], noticeHours: 2 })).toBeNull()
    expect(cancelNoticeFor({ subcategories: ['car-rental'], noticeHours: 2 })).toBeNull()
    expect(cancelNoticeFor({ subcategories: null, noticeHours: 2 })).toBeNull()
  })

  it('reads a numeric string (Postgres numeric)', () => {
    expect(cancelNoticeFor({ subcategories: ['restaurants'], noticeHours: '3' })).toBe(3)
  })
})

describe('cancelNoticeWording', () => {
  it('speaks of the restaurant for a table', () => {
    expect(cancelNoticeWording({ subcategories: ['restaurants'] })).toBe('restaurant')
    expect(cancelNoticeWording({ subcategories: ['hotels', 'restaurants'] })).toBe('restaurant')
  })

  it('speaks of the venue for a nightlife table', () => {
    expect(cancelNoticeWording({ subcategories: ['nightlife'] })).toBe('venue')
  })

  it('speaks of the property for a room or a stay', () => {
    expect(cancelNoticeWording({ subcategories: ['hotels'] })).toBe('stay')
    expect(cancelNoticeWording({ subcategories: ['getaways'] })).toBe('stay')
    expect(cancelNoticeWording({ subcategories: ['hotels'], roomBooking: true })).toBe('stay')
  })
})

describe('cancelDeadline', () => {
  it('is the start minus the notice', () => {
    expect(cancelDeadline(at0('2027-03-01T17:00:00Z'), 2)).toEqual(at0('2027-03-01T15:00:00Z'))
  })

  it('is null without a notice', () => {
    expect(cancelDeadline(at0('2027-03-01T17:00:00Z'), null)).toBeNull()
    expect(cancelDeadline(at0('2027-03-01T17:00:00Z'), 0)).toBeNull()
  })
})

describe('what a venue may say once a booking starts', () => {
  const start = new Date('2026-12-22T17:00:00Z')
  const at = (time: string, over = {}) =>
    ownerVisitMoves(
      { subcategories: ['nightlife'], start, ...over },
      new Date(`2026-12-22T${time}Z`),
    )

  it('swaps cancelling for "Did not arrive" at the start', () => {
    expect(at('16:59:59')).toEqual({ mayCancel: true, mayMarkNoShow: false })
    expect(at('17:00:00')).toEqual({ mayCancel: false, mayMarkNoShow: true })
    expect(at('23:00:00')).toEqual({ mayCancel: false, mayMarkNoShow: true })
  })

  it('is the same for a restaurant', () => {
    const restaurant = { subcategories: ['restaurants'] }
    expect(at('16:59:59', restaurant)).toEqual({ mayCancel: true, mayMarkNoShow: false })
    expect(at('17:00:00', restaurant)).toEqual({ mayCancel: false, mayMarkNoShow: true })
  })

  it('leaves other listings, rooms and unreadable dates to the general rule', () => {
    for (const kind of ['hotels', 'getaways', 'guided-tours']) {
      expect(at('17:30:00', { subcategories: [kind] })).toBeNull()
    }
    expect(at('17:30:00', { roomBooking: true })).toBeNull()
    expect(at('17:30:00', { subcategories: ['restaurants', 'getaways'] })).toBeNull()
    expect(at('17:30:00', { start: new Date('x') })).toBeNull()
  })
})
