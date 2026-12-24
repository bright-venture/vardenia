import type { CancelNoticeWording } from '@vardenia/core/restaurant-booking'

/**
 * The `booking` and `account` message keys that word the cancellation notice
 * for each kind of place. Its own file because the browser loads it:
 * lib/cancel-notice carries the refusal in every language.
 */
export const CANCEL_NOTICE_KEYS = {
  restaurant: {
    rule: 'cancelNoticeRule',
    until: 'cancelNoticeUntil',
    closedRule: 'cancelClosedRule',
    closedAction: 'cancelClosedAction',
  },
  venue: {
    rule: 'cancelNoticeRuleVenue',
    until: 'cancelNoticeUntilVenue',
    // Names the place itself, so a table reads the same everywhere.
    closedRule: 'cancelClosedRule',
    closedAction: 'cancelClosedActionVenue',
  },
  stay: {
    rule: 'cancelNoticeRuleStay',
    until: 'cancelNoticeUntilStay',
    closedRule: 'cancelClosedRuleStay',
    closedAction: 'cancelClosedActionStay',
  },
} as const satisfies Record<CancelNoticeWording, Record<string, string>>

/** The keys for a wording as it comes from a response: a restaurant's when unknown. */
export function cancelNoticeKeys(wording: unknown) {
  return wording === 'stay' || wording === 'venue'
    ? CANCEL_NOTICE_KEYS[wording]
    : CANCEL_NOTICE_KEYS.restaurant
}
