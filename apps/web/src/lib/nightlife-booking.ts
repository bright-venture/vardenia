import {
  eventNightFor,
  nightOf,
  quoteNightlife,
  type DurationMode,
  type EventNight,
  type NightlifeConfig,
  type NightlifeQuote,
} from '@vardenia/core'
import type { BookingRules, ClosedPeriod, UnavailableReason } from './availability'
import type { OpeningHour } from './hours'
import { checkRestaurantRequest } from './restaurant-booking'

/**
 * A table request at a nightlife venue (17 December 2026).
 *
 * The same rules as a restaurant table - bookings on, lead time, furthest day
 * ahead, party size, closed dates, opening sessions, the end the server works
 * out - through checkRestaurantRequest, with no seating areas. Then the
 * venue's own things: the closed event night, the table type, the package and
 * extra, and the house rules tick. The quote it returns is the price the
 * booking stores; a price from the client is never read.
 */

export type NightlifeRequestRefusal =
  UnavailableReason | Extract<NightlifeQuote, { ok: false }>['reason'] | 'rules-not-accepted'

export type NightlifeAvailability =
  | {
      ok: true
      interval: { start: Date; end: Date }
      quote: Extract<NightlifeQuote, { ok: true }>
      event: EventNight | null
    }
  | { ok: false; reason: NightlifeRequestRefusal; detail?: Record<string, number> }

export interface NightlifeRequestCheck {
  rules: (BookingRules & { durationMode?: DurationMode | null }) | null | undefined
  hours: OpeningHour[] | null | undefined
  closures?: ClosedPeriod[] | null
  config: NightlifeConfig | null | undefined
  eventNights: readonly EventNight[] | null | undefined
  now?: Date
  start: Date
  partySize: number
  mode: DurationMode | null | undefined
  request: {
    tableType?: string | undefined
    packageId?: string | undefined
    extraId?: string | undefined
    rulesAccepted?: boolean | undefined
  }
}

/** Whether the venue has any house rule worth asking the guest to accept. */
export function hasHouseRules(config: NightlifeConfig | null | undefined): boolean {
  const rules = config?.rules
  if (!rules) return false
  return (
    (typeof rules.minAge === 'number' && rules.minAge > 0) ||
    (typeof rules.dressCode === 'string' && rules.dressCode.trim() !== '') ||
    (typeof rules.holdMinutes === 'number' && rules.holdMinutes > 0)
  )
}

export function checkNightlifeRequest(args: NightlifeRequestCheck): NightlifeAvailability {
  const base = checkRestaurantRequest({
    rules: args.rules,
    hours: args.hours,
    closures: args.closures,
    areas: [],
    area: null,
    ...(args.now ? { now: args.now } : {}),
    start: args.start,
    partySize: args.partySize,
    mode: args.mode,
  })
  if (!base.ok) return base

  const night = nightOf(args.start)
  const quote = quoteNightlife({
    config: args.config,
    eventNights: args.eventNights,
    night,
    partySize: Math.floor(args.partySize),
    ...(args.request.tableType ? { tableType: args.request.tableType } : {}),
    ...(args.request.packageId ? { packageId: args.request.packageId } : {}),
    ...(args.request.extraId ? { extraId: args.request.extraId } : {}),
  })
  if (!quote.ok) return { ok: false, reason: quote.reason }

  if (hasHouseRules(args.config) && args.request.rulesAccepted !== true) {
    return { ok: false, reason: 'rules-not-accepted' }
  }

  return {
    ok: true,
    interval: base.interval,
    quote,
    event: eventNightFor(args.eventNights, night),
  }
}
