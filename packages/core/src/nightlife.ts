import { roundMoney } from './stay'
import { formatUsd } from './price-quote'

/**
 * Nightlife booking rules (17 December 2026; spec
 * docs/superpowers/specs/2026-12-17-nightlife-booking-design.md).
 *
 * A nightlife venue sets its own event nights, table types, packages and
 * extras. This file is the pure part: which night a booking belongs to, which
 * event night is on it, and what the guest would pay. The booking service
 * recomputes the quote on the server; the guest form uses the same function
 * for the running total, so the two cannot disagree. Nothing here reads a
 * clock.
 */

export const EVENT_TYPES = [
  'live-dj',
  'live-band',
  'one-man-show',
  'karaoke',
  'ladies-night',
  'themed-party',
  'oriental-night',
  'comedy',
  'dinner-show',
  'open-mic',
  'other',
] as const
export type EventType = (typeof EVENT_TYPES)[number]

export const NIGHTLIFE_PRICE_UNITS = ['per-table', 'per-guest'] as const
export const NIGHTLIFE_EXTRA_UNITS = ['per-table', 'per-guest', 'each'] as const

export const MAX_NIGHTLIFE_PACKAGES = 20
export const MAX_NIGHTLIFE_EXTRAS = 20
export const MAX_TABLE_TYPES = 10

/** A themed night. `day` is the listing's weekday value ('mon'..'sun'). */
export interface EventNight {
  id?: string | null
  name: string
  type?: EventType | null
  day?: string | null
  /** YYYY-MM-DD, a single night. */
  date?: string | null
  /** HH:MM */
  startTime?: string | null
  closed?: boolean | null
}

export interface NightlifePackage {
  id: string
  name: string
  description?: string | null
  drinks?: string | null
  price: number
  unit: 'per-table' | 'per-guest'
  minGuests?: number | null
  maxGuests?: number | null
  /** Event night ids it is offered on; empty or absent means every night. */
  nights?: string[] | null
  /** Table type ids it is offered on; empty or absent means every table type. */
  tableTypes?: string[] | null
  active?: boolean | null
}

export interface NightlifeExtra {
  id: string
  name: string
  price: number
  unit: 'per-table' | 'per-guest' | 'each'
  active?: boolean | null
}

export interface TableType {
  id: string
  name: string
  note?: string | null
  minSeats?: number | null
  maxSeats?: number | null
}

export interface HouseRules {
  minAge?: number | null
  dressCode?: string | null
  holdMinutes?: number | null
}

export interface NightlifeConfig {
  tableTypes?: TableType[] | null
  /** The venue has a smoking section, so a guest may ask for it (22 December 2026). */
  smokingSection?: boolean | null
  packages?: NightlifePackage[] | null
  extras?: NightlifeExtra[] | null
  rules?: HouseRules | null
}

/** Whether a listing is filed under nightlife. */
export function isNightlifeListing(
  subcategories: readonly (string | null | undefined)[] | null | undefined,
): boolean {
  return (subcategories ?? []).some((slug) => slug === 'nightlife')
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

/** A night ends at 06:00: a table booked for 01:00 belongs to the evening before. */
const NIGHT_ENDS_HOUR = 6

const beirutParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Beirut',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
})

/** "YYYY-MM-DD" of the Beirut evening a start belongs to (before 06:00 is the night before). */
export function nightOf(start: Date): string {
  const parts = Object.fromEntries(beirutParts.formatToParts(start).map((p) => [p.type, p.value]))
  const day = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)))
  if (Number(parts.hour) < NIGHT_ENDS_HOUR) day.setUTCDate(day.getUTCDate() - 1)
  return day.toISOString().slice(0, 10)
}

/** The event night on a date: a dated night wins over a weekly one. Null when none. */
export function eventNightFor(
  nights: readonly EventNight[] | null | undefined,
  night: string,
): EventNight | null {
  const list = nights ?? []
  const dated = list.find((n) => n.date === night)
  if (dated) return dated
  const weekday = WEEKDAYS[new Date(`${night}T00:00:00Z`).getUTCDay()]
  return list.find((n) => !n.date && n.day === weekday) ?? null
}

export type NightlifeRefusal =
  | 'night-closed'
  | 'table-type-unknown'
  | 'party-outside-seats'
  | 'package-unknown'
  | 'package-not-offered'
  | 'package-not-on-table'
  | 'party-outside-package'
  | 'extra-unknown'

export type NightlifeQuote =
  | {
      ok: true
      total: number
      currency: 'USD'
      lines: { label: string; amount: number }[]
      packageName: string | null
      extraName: string | null
    }
  | { ok: false; reason: NightlifeRefusal }

const outside = (n: number, min?: number | null, max?: number | null) =>
  (typeof min === 'number' && n < min) || (typeof max === 'number' && n > max)

const unitWord = (unit: string) =>
  unit === 'per-guest' ? 'per guest' : unit === 'per-table' ? 'per table' : 'each'

/**
 * What the guest would pay at the venue. Table only (no package, no extra) is
 * a valid zero quote. Prices are rounded per line; the total is the sum.
 */
export function quoteNightlife(args: {
  config: NightlifeConfig | null | undefined
  eventNights: readonly EventNight[] | null | undefined
  night: string
  partySize: number
  tableType?: string
  packageId?: string
  extraId?: string
}): NightlifeQuote {
  const { config, night, partySize } = args
  const event = eventNightFor(args.eventNights, night)
  if (event?.closed) return { ok: false, reason: 'night-closed' }

  const types = config?.tableTypes ?? []
  if (types.length > 0 || args.tableType) {
    const type = types.find((t) => t.id === args.tableType)
    if (!type) return { ok: false, reason: 'table-type-unknown' }
    if (outside(partySize, type.minSeats, type.maxSeats)) {
      return { ok: false, reason: 'party-outside-seats' }
    }
  }

  const lines: { label: string; amount: number }[] = []
  let packageName: string | null = null
  let extraName: string | null = null

  if (args.packageId) {
    const pack = (config?.packages ?? []).find((p) => p.id === args.packageId)
    if (!pack || pack.active === false) return { ok: false, reason: 'package-unknown' }
    const scoped = pack.nights ?? []
    if (scoped.length > 0 && !(event?.id && scoped.includes(event.id))) {
      return { ok: false, reason: 'package-not-offered' }
    }
    const onTables = pack.tableTypes ?? []
    if (onTables.length > 0 && !(args.tableType && onTables.includes(args.tableType))) {
      return { ok: false, reason: 'package-not-on-table' }
    }
    if (outside(partySize, pack.minGuests, pack.maxGuests)) {
      return { ok: false, reason: 'party-outside-package' }
    }
    const unit = roundMoney(pack.price)
    const guests = pack.unit === 'per-guest' ? partySize : 1
    packageName = pack.name
    lines.push({
      label:
        pack.unit === 'per-guest'
          ? `${pack.name}, ${partySize} ${partySize === 1 ? 'guest' : 'guests'} x ${formatUsd(unit)}`
          : `${pack.name}, ${unitWord(pack.unit)} at ${formatUsd(unit)}`,
      amount: roundMoney(unit * guests),
    })
  }

  if (args.extraId) {
    const extra = (config?.extras ?? []).find((e) => e.id === args.extraId)
    if (!extra || extra.active === false) return { ok: false, reason: 'extra-unknown' }
    const unit = roundMoney(extra.price)
    const guests = extra.unit === 'per-guest' ? partySize : 1
    extraName = extra.name
    lines.push({
      label:
        extra.unit === 'per-guest'
          ? `${extra.name}, ${partySize} ${partySize === 1 ? 'guest' : 'guests'} x ${formatUsd(unit)}`
          : `${extra.name}, ${unitWord(extra.unit)} at ${formatUsd(unit)}`,
      amount: roundMoney(unit * guests),
    })
  }

  const total = roundMoney(lines.reduce((sum, line) => sum + line.amount, 0))
  return { ok: true, total, currency: 'USD', lines, packageName, extraName }
}

type PricedBooking = {
  nightlife?: { packageId?: string | null } | null
  price?: { total?: number | null; nights?: number | null } | null
}

/** A hotel or guest house booking priced when it was made: only a stay has nights. */
export const isPricedStay = (booking: PricedBooking | null | undefined): boolean =>
  (booking?.price?.nights ?? 0) > 0

/**
 * The price a nightlife package (the package, plus any extra) or a stay was
 * booked at, or null when there was none and the venue types the bill as usual.
 *
 * It is the bill unless the visit turned out differently (22 December 2026): the
 * guest dropped the package, fewer came, or they ordered more. The venue may
 * then enter another figure, with a reason the guest and the team both see.
 * Stays follow the same rule since 24 December 2026.
 */
export function fixedBillFor(booking: PricedBooking | null | undefined): number | null {
  if (!booking?.nightlife?.packageId && !isPricedStay(booking)) return null
  const total = booking?.price?.total
  return typeof total === 'number' && Number.isFinite(total) && total > 0 ? total : null
}

/** Why a bill is not the price it was booked at. */
export const BILL_CHANGE_REASONS = [
  'no-package',
  'guest-count',
  'package-changed',
  'ordered-more',
  'other',
] as const
export type BillChangeReason = (typeof BILL_CHANGE_REASONS)[number]
/** The ones a hotel or guest house can choose: the others are about a night out's package. */
export const STAY_BILL_CHANGE_REASONS: readonly BillChangeReason[] = [
  'guest-count',
  'ordered-more',
  'other',
]
export const MAX_BILL_CHANGE_NOTE = 200

export const isBillChangeReason = (value: unknown): value is BillChangeReason =>
  typeof value === 'string' && (BILL_CHANGE_REASONS as readonly string[]).includes(value)

type BilledBooking = PricedBooking & {
  amount?: number | null
  billChangeReason?: string | null
  billChangeNote?: string | null
}

const sameMoney = (a: number, b: number) => Math.round(a * 100) === Math.round(b * 100)

export interface BillChange {
  /** The price it was booked at. */
  booked: number
  /** Null when the team corrected the amount without giving one. */
  reason: BillChangeReason | null
  /** What the venue wrote, for "other". */
  note: string | null
}

/** How the bill differs from the booked price; null when it does not, or none is entered. */
export function billChangeOf(booking: BilledBooking | null | undefined): BillChange | null {
  const booked = fixedBillFor(booking)
  const amount = booking?.amount
  if (booked === null || typeof amount !== 'number' || sameMoney(amount, booked)) return null
  return {
    booked,
    reason: isBillChangeReason(booking?.billChangeReason) ? booking.billChangeReason : null,
    note: booking?.billChangeNote?.trim() || null,
  }
}

/**
 * The guest's own figure, for comparing with the venue's. A package booking
 * starts with the booked price copied into `guestAmount`; that is not something
 * the guest said, so a changed bill is not a disagreement with them. Nothing is
 * copied for a stay: there the figure is always the guest's.
 */
export function guestsOwnAmount(
  booking: BilledBooking & { guestAmount?: number | null },
): number | null {
  const said = booking.guestAmount
  if (typeof said !== 'number') return null
  const booked = booking.nightlife?.packageId ? fixedBillFor(booking) : null
  return booked !== null && sameMoney(said, booked) ? null : said
}
