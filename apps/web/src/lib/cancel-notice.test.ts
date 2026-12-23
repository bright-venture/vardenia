import { describe, expect, it } from 'vitest'
import { bookingCancelState, cancelNoticeRefusal } from './cancel-notice'

/** The account page's view of the cancellation notice (Task 7, B10). */

const START = '2027-03-01T17:00:00.000Z' // 19:00 in Beirut
const END = '2027-03-01T19:00:00.000Z'
const at = (iso: string) => new Date(iso)

const listing = (notice: unknown, subcategories = ['restaurants']) => ({
  id: 10,
  subcategories,
  booking: { cancellationNoticeHours: notice },
})

const row = (over: Record<string, unknown> = {}) => ({
  status: 'confirmed',
  start: START,
  end: END,
  business: listing(2),
  ...over,
})

describe('bookingCancelState', () => {
  it('offers the cancel before the notice, with the deadline', () => {
    const state = bookingCancelState(row(), at('2027-03-01T14:59:00Z'))
    expect(state.mayCancel).toBe(true)
    expect(state.deadline).toEqual(at('2027-03-01T15:00:00Z'))
    expect(state.deadlinePassed).toBe(false)
  })

  it('takes it away inside the notice and still gives the deadline', () => {
    const state = bookingCancelState(row(), at('2027-03-01T15:01:00Z'))
    expect(state.mayCancel).toBe(false)
    expect(state.deadline).toEqual(at('2027-03-01T15:00:00Z'))
    // So the page says it ended rather than "until 17:00" (9 December 2026).
    expect(state.deadlinePassed).toBe(true)
    // The rule the page states: the restaurant's own notice.
    expect(state.noticeHours).toBe(2)
  })

  it('leaves a pending request cancellable at 18:59', () => {
    const state = bookingCancelState(row({ status: 'pending' }), at('2027-03-01T16:59:00Z'))
    expect(state.mayCancel).toBe(true)
    // The rule is not stated on a request: it binds accepted bookings only.
    expect(state.deadline).toBeNull()
  })

  it('changes nothing for notice 0, empty, an unreadable listing or another kind', () => {
    const now = at('2027-03-01T16:59:00Z')
    for (const business of [
      listing(0, ['hotels']),
      listing(null, ['getaways']),
      listing(2, ['guided-tours']),
      10,
    ]) {
      expect(bookingCancelState(row({ business }), now)).toMatchObject({
        mayCancel: true,
        deadline: null,
      })
    }
  })

  // Flipped in Task 12b: hotels and guest houses (and a room line at a hotel
  // also filed as a restaurant) were "changes nothing"; they now follow the rule.
  it('applies to a hotel room and a guest house', () => {
    const inside = at('2027-03-01T16:59:00Z')
    const before = at('2027-03-01T14:59:00Z')
    const rooms = [{ roomType: 1, count: 1 }]
    for (const over of [
      { business: listing(2, ['hotels']), rooms },
      { business: listing(2, ['hotels']) },
      { business: listing(2, ['getaways']) },
    ]) {
      expect(bookingCancelState(row(over), inside)).toEqual({
        mayCancel: false,
        deadline: at('2027-03-01T15:00:00Z'),
        deadlinePassed: true,
        noticeHours: 2,
        wording: 'stay',
      })
      expect(bookingCancelState(row(over), before).mayCancel).toBe(true)
    }
  })

  it('applies to a nightlife table, worded for the venue', () => {
    const state = bookingCancelState(
      row({ business: listing(2, ['nightlife']) }),
      at('2027-03-01T15:01:00Z'),
    )
    expect(state).toMatchObject({ mayCancel: false, deadlinePassed: true, wording: 'venue' })
  })

  it.each([
    ['restaurants', null],
    ['restaurants', 0],
    ['nightlife', null],
  ])('closes a table (%s, notice %s) at its start', (kind, notice) => {
    const table = row({ business: listing(notice, [kind]) })
    const start = new Date(table.start)
    expect(bookingCancelState(table, new Date(start.getTime() - 1))).toMatchObject({
      mayCancel: true,
      deadline: start,
      deadlinePassed: false,
      noticeHours: null,
    })
    expect(bookingCancelState(table, start)).toMatchObject({
      mayCancel: false,
      deadlinePassed: true,
    })
    const room = row({ business: listing(null, ['hotels']) })
    expect(bookingCancelState(room, start)).toMatchObject({ mayCancel: true, deadline: null })
  })

  it('words a table as a restaurant booking', () => {
    const now = at('2027-03-01T14:59:00Z')
    expect(bookingCancelState(row(), now).wording).toBe('restaurant')
  })

  it('gives no deadline once the booking is over or settled', () => {
    expect(bookingCancelState(row(), at('2027-03-01T20:00:00Z')).deadline).toBeNull()
    expect(
      bookingCancelState(row({ status: 'cancelled' }), at('2027-03-01T10:00:00Z')).deadline,
    ).toBeNull()
  })
})

describe('cancelNoticeRefusal', () => {
  it('names the notice', () => {
    expect(cancelNoticeRefusal(2, 'en')).toMatch(/2 hours before the start/)
    expect(cancelNoticeRefusal(1, 'en')).toMatch(/1 hour before/)
  })

  it('falls back to English for an unknown language', () => {
    expect(cancelNoticeRefusal(2, 'xx')).toMatch(/call the restaurant/)
    expect(cancelNoticeRefusal(2, undefined)).toMatch(/call the restaurant/)
  })

  it('has every language', () => {
    for (const locale of ['ar', 'fr', 'es', 'pt', 'ru', 'zh', 'hi', 'bn', 'ur']) {
      expect(cancelNoticeRefusal(2, locale)).not.toBe(cancelNoticeRefusal(2, 'en'))
      expect(cancelNoticeRefusal(2, locale, 'stay')).not.toBe(cancelNoticeRefusal(2, 'en', 'stay'))
      expect(cancelNoticeRefusal(2, locale, 'venue')).not.toBe(cancelNoticeRefusal(2, locale))
      expect(cancelNoticeRefusal(2, locale, 'stay')).not.toBe(cancelNoticeRefusal(2, locale))
    }
  })

  it('speaks of check-in and the property for a stay', () => {
    expect(cancelNoticeRefusal(24, 'en', 'stay')).toBe(
      'Bookings at this property can be cancelled online until 24 hours before check-in. After that, please contact the property.',
    )
    expect(cancelNoticeRefusal(1, 'en', 'stay')).toMatch(/1 hour before check-in/)
    expect(cancelNoticeRefusal(2, 'xx', 'stay')).toMatch(/contact the property/)
  })
})
