import { describe, expect, it } from 'vitest'
import { isWalkIn, reviewEligibility } from './review-eligibility'

const ok = {
  status: 'completed',
  guestAnswer: null,
  subcategories: ['restaurants'],
  bookingEnabled: true,
  alreadyReviewed: false,
}

describe('reviewEligibility', () => {
  it('allows a completed booking at a bookable listing not yet reviewed', () => {
    expect(reviewEligibility(ok)).toEqual({ ok: true })
  })

  it('allows it when the guest confirmed they came', () => {
    expect(reviewEligibility({ ...ok, guestAnswer: 'came' })).toEqual({ ok: true })
  })

  it.each(['confirmed', 'pending', 'cancelled', 'no-show'])('refuses a %s booking', (status) => {
    expect(reviewEligibility({ ...ok, status })).toEqual({ ok: false, code: 'not-eligible' })
  })

  it('refuses when the guest said they did not come, even if completed', () => {
    expect(reviewEligibility({ ...ok, guestAnswer: 'did-not-come' })).toEqual({
      ok: false,
      code: 'not-eligible',
    })
  })

  it('booking on for a kind that cannot take bookings counts as walk-in: open, once', () => {
    const facts = { alreadyReviewed: false, bookingEnabled: true, subcategories: ['cafes'] }
    expect(reviewEligibility(facts)).toEqual({ ok: true })
    expect(reviewEligibility({ ...facts, alreadyReviewed: true })).toEqual({
      ok: false,
      code: 'already-reviewed',
    })
  })

  it.each([false, null, undefined])(
    'a walk-in listing (booking.enabled %s) is open with no booking at all',
    (bookingEnabled) => {
      expect(
        reviewEligibility({ alreadyReviewed: false, bookingEnabled, subcategories: ['cafes'] }),
      ).toEqual({ ok: true })
      expect(
        reviewEligibility({ alreadyReviewed: false, bookingEnabled, subcategories: null }),
      ).toEqual({ ok: true })
    },
  )

  it('a walk-in listing still allows one review only', () => {
    expect(reviewEligibility({ alreadyReviewed: true, bookingEnabled: false })).toEqual({
      ok: false,
      code: 'already-reviewed',
    })
  })

  it('refuses a listing already reviewed', () => {
    expect(reviewEligibility({ ...ok, alreadyReviewed: true })).toEqual({
      ok: false,
      code: 'already-reviewed',
    })
  })

  it('accepts a listing with one bookable and one non-bookable kind, a hotel and a guest house', () => {
    expect(reviewEligibility({ ...ok, subcategories: ['cafes', 'restaurants'] }).ok).toBe(true)
    expect(reviewEligibility({ ...ok, subcategories: ['hotels'] }).ok).toBe(true)
    expect(reviewEligibility({ ...ok, subcategories: ['getaways'] }).ok).toBe(true)
  })
})

describe('isWalkIn', () => {
  it.each([
    [false, ['restaurants'], true],
    [null, ['restaurants'], true],
    [undefined, ['hotels'], true],
    [true, ['cafes'], true],
    [true, [], true],
    [true, null, true],
    [true, ['restaurants'], false],
    [true, ['hotels'], false],
    [true, ['getaways'], false],
    [true, ['cafes', 'restaurants'], false],
  ] as const)('enabled %s, kinds %j => %s', (bookingEnabled, subcategories, expected) => {
    expect(isWalkIn({ bookingEnabled, subcategories })).toBe(expected)
  })
})
