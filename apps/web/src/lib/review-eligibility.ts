import { canTakeBookings } from '@vardenia/core'

/**
 * Whether a customer may review a listing, from one booking.
 *
 * Two kinds of listing (Task 12c), the same for every kind of place:
 *  - Walk-in (see `isWalkIn`): no bookings to prove a visit, so any signed-in
 *    customer may review at any time, once per listing.
 *  - Booking on: the customer books, the business marks the visit `completed`,
 *    and only then can they review, once per listing. `confirmed` is not enough
 *    even when its time has passed. A guest who answered that they did not come
 *    is refused whatever the business marked.
 *
 * A listing that turns booking on later keeps the reviews already posted (a past
 * reviewer is `already-reviewed`) and asks for a completed booking from then on.
 *
 * The one rule, shared by the /reviews route (lib/review-service) and the account
 * page that offers the link, so the page never invites a review the route will
 * refuse. Order matters for the code a caller sees: the booking, then the
 * one-per-listing rule.
 */
export type ReviewEligibility =
  { ok: true } | { ok: false; code: 'not-eligible' | 'already-reviewed' }

export interface ReviewEligibilityFacts {
  status?: string | null
  guestAnswer?: string | null
  subcategories?: readonly string[] | null
  bookingEnabled?: boolean | null
  alreadyReviewed: boolean
}

/**
 * A listing with no booking: booking is not on, or is on for a kind that can no
 * longer take bookings (a stale flag). The same test as the walk-in filter
 * (`booking.enabled` not true), plus the kind check. The one definition, used by
 * the rule below and by lib/review-service.
 */
export function isWalkIn(facts: {
  bookingEnabled?: boolean | null
  subcategories?: readonly string[] | null
}): boolean {
  return !(facts.bookingEnabled === true && canTakeBookings(facts.subcategories ?? []))
}

export function reviewEligibility(facts: ReviewEligibilityFacts): ReviewEligibility {
  if (isWalkIn(facts)) {
    return facts.alreadyReviewed ? { ok: false, code: 'already-reviewed' } : { ok: true }
  }
  if (facts.status !== 'completed' || facts.guestAnswer === 'did-not-come') {
    return { ok: false, code: 'not-eligible' }
  }
  if (facts.alreadyReviewed) return { ok: false, code: 'already-reviewed' }
  return { ok: true }
}
