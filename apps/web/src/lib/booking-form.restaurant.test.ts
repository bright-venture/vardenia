import { describe, expect, it } from 'vitest'
import { bookingFormModel, bookingRequestTimes, tableTimeNote } from './booking-form'
import { beirutInstant } from './beirut'
import type { BookingRules } from './availability'

/**
 * The restaurant form (Task 4, 4 December 2026): the guest picks a day and a
 * time, and the server works out how long the table is held. So the form
 * sends only `start`, and offers no duration.
 */

const NOW = new Date('2026-12-10T08:00:00Z')
const rules: BookingRules = {
  enabled: true,
  minDurationMinutes: 90,
  maxDurationMinutes: 180,
}

describe('bookingFormModel for a restaurant', () => {
  it('offers no duration', () => {
    const model = bookingFormModel(rules, NOW, { restaurant: true })
    expect(model.restaurant).toBe(true)
    expect(model.mode).toBe('sitting')
    expect(model.durationOptions).toEqual([])
  })

  it('leaves every other sitting place as it was', () => {
    const model = bookingFormModel(rules, NOW)
    expect(model.restaurant).toBe(false)
    expect(model.durationOptions).toEqual([90, 120, 150, 180])
  })
})

/** PRD B3 (final review): the duration tag the form states to the guest. */
describe('bookingFormModel: the duration tag', () => {
  it("is the listing's tag at a restaurant, unset read as two hours", () => {
    expect(bookingFormModel(rules, NOW, { restaurant: true }).durationTag).toBe('2h')
    expect(
      bookingFormModel({ ...rules, durationMode: 'open' } as BookingRules, NOW, {
        restaurant: true,
      }).durationTag,
    ).toBe('open')
    expect(
      bookingFormModel({ ...rules, durationMode: '2h' } as BookingRules, NOW, {
        restaurant: true,
      }).durationTag,
    ).toBe('2h')
  })

  it('is absent everywhere else: a sitting, a hotel or a guest house stay', () => {
    const open = { ...rules, durationMode: 'open' } as BookingRules
    expect(bookingFormModel(open, NOW).durationTag).toBeUndefined()
    const nights = { ...open, minDurationMinutes: 1440, maxDurationMinutes: 1440 * 7 }
    expect(bookingFormModel(nights, NOW, { subcategories: ['hotels'] }).durationTag).toBeUndefined()
    expect(
      bookingFormModel(nights, NOW, { subcategories: ['getaways'] }).durationTag,
    ).toBeUndefined()
    // A restaurant whose rules book nights is not a table either.
    expect(bookingFormModel(nights, NOW, { restaurant: true }).durationTag).toBeUndefined()
  })
})

describe('bookingRequestTimes', () => {
  it('sends only the start for a restaurant', () => {
    const model = bookingFormModel(rules, NOW, { restaurant: true })
    const times = bookingRequestTimes(model, { date: '2026-12-15', time: '20:00' })
    expect(times).toEqual({ start: beirutInstant('2026-12-15', '20:00')!.toISOString() })
    expect(times).not.toHaveProperty('end')
  })

  it('is null for a restaurant time it cannot read', () => {
    const model = bookingFormModel(rules, NOW, { restaurant: true })
    expect(bookingRequestTimes(model, { date: '2026-12-15', time: '' })).toBeNull()
  })

  it('still sends start and end for any other sitting, and for nights', () => {
    const sitting = bookingFormModel(rules, NOW)
    expect(
      bookingRequestTimes(sitting, { date: '2026-12-15', time: '20:00', durationMinutes: 90 }),
    ).toEqual({
      start: beirutInstant('2026-12-15', '20:00')!.toISOString(),
      end: beirutInstant('2026-12-15', '21:30')!.toISOString(),
    })
    const nights = bookingFormModel(
      { ...rules, minDurationMinutes: 1440, maxDurationMinutes: 1440 * 7 },
      NOW,
    )
    expect(bookingRequestTimes(nights, { date: '2026-12-15', nights: 2 })).toHaveProperty('end')
  })
})

/** The cancellation notice, stated in the form (Task 7, B10). */
describe('bookingFormModel cancellation notice', () => {
  const withNotice = (notice: unknown) =>
    ({ ...rules, cancellationNoticeHours: notice }) as unknown as BookingRules

  it('carries a restaurant notice for the form to state', () => {
    expect(bookingFormModel(withNotice(2), NOW, { restaurant: true }).cancelNoticeHours).toBe(2)
  })

  it('carries none when empty or 0', () => {
    for (const notice of [0, null, undefined]) {
      expect(
        bookingFormModel(withNotice(notice), NOW, { restaurant: true }).cancelNoticeHours,
      ).toBeUndefined()
    }
  })

  it('carries none when the kind is not given (as before)', () => {
    expect(bookingFormModel(withNotice(2), NOW).cancelNoticeHours).toBeUndefined()
  })

  it('words a restaurant notice for the restaurant', () => {
    expect(
      bookingFormModel(withNotice(2), NOW, { restaurant: true, subcategories: ['restaurants'] })
        .cancelNoticeWording,
    ).toBe('restaurant')
  })

  it('words a nightlife notice for the venue', () => {
    expect(
      bookingFormModel(withNotice(2), NOW, { restaurant: true, subcategories: ['nightlife'] })
        .cancelNoticeWording,
    ).toBe('venue')
  })

  // Task 12b: hotels and guest houses state their notice too, worded as a stay.
  const nightly = (notice: unknown) =>
    ({
      ...rules,
      minDurationMinutes: 1440,
      maxDurationMinutes: 1440 * 7,
      cancellationNoticeHours: notice,
    }) as unknown as BookingRules

  it('carries a hotel or guest-house notice, worded as a stay', () => {
    for (const subcategories of [['hotels'], ['getaways'], ['getaways', 'restaurants']]) {
      const model = bookingFormModel(nightly(24), NOW, { subcategories })
      expect(model.cancelNoticeHours, subcategories.join()).toBe(24)
      expect(model.cancelNoticeWording).toBe('stay')
    }
  })

  it('carries none for a hotel or guest house with notice 0 or empty', () => {
    for (const subcategories of [['hotels'], ['getaways']]) {
      for (const notice of [0, null, undefined]) {
        expect(
          bookingFormModel(nightly(notice), NOW, { subcategories }).cancelNoticeHours,
        ).toBeUndefined()
      }
    }
  })

  it('carries none for any other kind of place', () => {
    for (const subcategories of [['guided-tours'], ['car-rental'], []]) {
      expect(
        bookingFormModel(withNotice(2), NOW, { subcategories }).cancelNoticeHours,
        subcategories.join(),
      ).toBeUndefined()
    }
  })
})

/** What the guest is told about the picked time before sending (22 December 2026). */
describe('tableTimeNote', () => {
  // 22 December 2026 is a Tuesday.
  const hours = [{ day: 'tue' as const, opens: '09:00', closes: '20:00' }]
  const model = (extra: object = {}) =>
    bookingFormModel({ ...rules, ...extra } as BookingRules, NOW, { restaurant: true, hours })
  const note = (time: string, extra?: object) => tableTimeNote(model(extra), '2026-12-22', time)

  it('says nothing special while two hours fit', () => {
    expect(note('18:00')).toBeNull()
  })

  it('says the table is held until closing when they do not', () => {
    expect(note('19:00')).toEqual({ kind: 'until-close', time: '20:00' })
    expect(note('19:00', { durationMode: 'open' })).toBeNull()
  })

  it('names the last booking when the time is too late', () => {
    expect(note('19:30')).toEqual({ kind: 'too-late', time: '19:00' })
    expect(note('19:30', { lastBookingMinutes: '30' })).toEqual({
      kind: 'until-close',
      time: '20:00',
    })
  })

  it('leaves a closed hour, and a place with no hours, to the server', () => {
    expect(note('20:30')).toBeNull()
    const none = bookingFormModel(rules, NOW, { restaurant: true })
    expect(tableTimeNote(none, '2026-12-22', '19:30')).toBeNull()
  })
})
