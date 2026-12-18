import type { Where } from 'payload'
import { BOOKING_STATUSES, type BookingStatus } from '@vardenia/core/booking'
import { addDays, beirutInstant } from './beirut'

/**
 * Turning a query string into a bookings query.
 *
 * The partner dashboard began as three fixed lists - requests, upcoming, past -
 * which is the right shape for a venue with four bookings and the wrong one the
 * moment it has four hundred. A restaurant looking for one table on Saturday
 * should not be scrolling.
 *
 * # Filters live in the URL
 *
 * Same choice as the public directory, for the same reasons: every view is a
 * real address somebody can bookmark, reload, or send to the colleague who
 * actually answers the phone. It also means the page stays a server component
 * with no client state to fall out of step with what is on screen.
 *
 * # Parsed, not trusted
 *
 * Everything here arrives from a query string, so an unknown status or an
 * invented window falls back to the default rather than reaching the database.
 * Anything that did reach it would be filtered by the collection's own access
 * rules anyway - an owner's query is constrained to their own listings before it
 * runs - but a filter that silently means nothing is a page that looks broken,
 * and one that throws is worse.
 */

export const BOOKING_WINDOWS = ['upcoming', 'past', 'all'] as const
export type BookingWindow = (typeof BOOKING_WINDOWS)[number]

/**
 * The order of the list (restaurant booking B6, 9 December 2026). Soonest or
 * latest visit first, or the newest requests first, which is how a busy
 * restaurant works through what just arrived.
 */
export const BOOKING_SORTS = ['soonest', 'latest', 'received'] as const
export type BookingSort = (typeof BOOKING_SORTS)[number]

export interface BookingFilter {
  status: BookingStatus | 'all'
  window: BookingWindow
  /** A reference, or part of a guest's name. Trimmed; empty means no search. */
  search: string
  /**
   * One Beirut calendar day, YYYY-MM-DD: the bookings that start on it,
   * whatever the window (9 December 2026). Empty means every day.
   */
  day: string
  /** Null means the window's own order: soonest ahead, latest looking back. */
  sort: BookingSort | null
}

export const DEFAULT_FILTER: BookingFilter = {
  status: 'all',
  window: 'upcoming',
  search: '',
  day: '',
  sort: null,
}

export const isStatus = (value: unknown): value is BookingStatus =>
  BOOKING_STATUSES.includes(value as BookingStatus)

const isWindow = (value: unknown): value is BookingWindow =>
  BOOKING_WINDOWS.includes(value as BookingWindow)

const isSort = (value: unknown): value is BookingSort =>
  BOOKING_SORTS.includes(value as BookingSort)

/** A real calendar day written YYYY-MM-DD, or ''. */
export function parseDay(value: unknown): string {
  // This century only: a half-typed year like 0002 is not a day anyone means.
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return ''
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : ''
}

export interface RawFilterParams {
  status?: string
  window?: string
  q?: string
  day?: string
  sort?: string
}

export function parseBookingFilter(params: RawFilterParams | undefined): BookingFilter {
  const status = params?.status
  const window = params?.window

  return {
    status: isStatus(status) ? status : 'all',
    window: isWindow(window) ? window : DEFAULT_FILTER.window,
    /**
     * Capped, because this ends up in a `like` against an indexed column and a
     * ten-kilobyte query string is not a search anybody typed.
     */
    search: (params?.q ?? '').trim().slice(0, 100),
    day: parseDay(params?.day),
    sort: isSort(params?.sort) ? params.sort : null,
  }
}

/**
 * True when the reader has narrowed anything, so the page can say so. The
 * order is not a narrowing: a sorted list still holds every booking.
 */
export const isFiltered = (filter: BookingFilter): boolean =>
  filter.status !== DEFAULT_FILTER.status ||
  filter.window !== DEFAULT_FILTER.window ||
  filter.search !== '' ||
  filter.day !== ''

/** The query string for a filter, so links can be built without string juggling. */
export function bookingFilterQuery(filter: BookingFilter): string {
  const parts: string[] = []
  if (filter.status !== 'all') parts.push(`status=${encodeURIComponent(filter.status)}`)
  if (filter.window !== DEFAULT_FILTER.window) parts.push(`window=${filter.window}`)
  if (filter.search) parts.push(`q=${encodeURIComponent(filter.search)}`)
  if (filter.day) parts.push(`day=${filter.day}`)
  if (filter.sort) parts.push(`sort=${filter.sort}`)
  return parts.length > 0 ? `?${parts.join('&')}` : ''
}

/**
 * The `Where` for a filter.
 *
 * `customerIds` is resolved by the caller, which is the only place that may look
 * at the Customers collection - an owner cannot read it, so a search by guest
 * name has to be turned into ids first and the ids passed in here. Undefined
 * means "no name lookup was done"; an empty array means "looked, found nobody",
 * and those have to behave differently or a search for a name that matches no
 * customer would quietly return every booking instead of none.
 *
 * Nothing in here constrains the query to the owner's own listings. That is
 * deliberate and important: the Bookings collection does it, in the database,
 * from the session. A second copy of that rule living here is a second copy that
 * can be edited by somebody who does not know the first one exists.
 */
export function bookingFilterWhere(
  filter: BookingFilter,
  options: { now?: Date; customerIds?: (string | number)[] } = {},
): Where {
  const now = options.now ?? new Date()
  const and: Where[] = []

  if (filter.status !== 'all') {
    and.push({ status: { equals: filter.status } })
  }

  /**
   * Split on `end`, not `start`, and the difference is a booking in progress. A
   * table that sat down at eight is not in the past at nine, and a venue looking
   * at tonight's list must still see it.
   */
  /**
   * A chosen day replaces the window: "Saturday" means every booking starting
   * on Saturday in Beirut, including one already over.
   */
  const dayStart = filter.day ? beirutInstant(filter.day, '00:00') : null
  const dayEnd = filter.day ? beirutInstant(addDays(filter.day, 1), '00:00') : null
  if (dayStart && dayEnd) {
    and.push({ start: { greater_than_equal: dayStart.toISOString() } })
    and.push({ start: { less_than: dayEnd.toISOString() } })
  } else if (filter.window === 'upcoming') {
    and.push({ end: { greater_than_equal: now.toISOString() } })
  } else if (filter.window === 'past') {
    and.push({ end: { less_than: now.toISOString() } })
  }

  if (filter.search) {
    const byReference: Where = { reference: { like: filter.search } }

    and.push(
      options.customerIds && options.customerIds.length > 0
        ? { or: [byReference, { customer: { in: options.customerIds } }] }
        : byReference,
    )
  }

  if (and.length === 0) return {}
  if (and.length === 1) return and[0] as Where
  return { and }
}

/**
 * The database sort for a filter. Without a choice: soonest first when looking
 * ahead or at one day, most recent first when looking back. A venue reading its
 * history wants last night at the top, not the oldest booking it ever took.
 */
export function bookingSortFor(filter: BookingFilter): 'start' | '-start' | '-createdAt' {
  const sort = filter.sort ?? (filter.window === 'past' && !filter.day ? 'latest' : 'soonest')
  if (sort === 'received') return '-createdAt'
  return sort === 'latest' ? '-start' : 'start'
}
