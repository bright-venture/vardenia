import type { BookingStatus } from '@vardenia/core/booking'
import { beirutDate } from './beirut'
import { isStatus, parseDay } from './booking-filters'

export type CustomerBookingQuery = {
  status?: string | string[]
  from?: string | string[]
  to?: string | string[]
  period?: string | string[]
  page?: string | string[]
}

type Period = 'upcoming' | 'past'
type Visit = { start: string; end: string; status: BookingStatus }
const PAGE_SIZE = 20

/** Both ends are inclusive, so a guest can find a stay by any day shown on its card. */
export function customerBookingResults<T extends Visit>(
  periods: Record<Period, T[]>,
  query: CustomerBookingQuery,
) {
  const status = isStatus(query.status) ? query.status : 'all'
  const from = parseDay(query.from)
  const to = parseDay(query.to)
  const invalid = (Boolean(query.from) && !from) || (Boolean(query.to) && !to)
  const error = invalid ? 'invalidDates' : from && to && from > to ? 'reversedDates' : null
  function matches(visit: T) {
    if (error || (status !== 'all' && visit.status !== status)) return false
    if (from && beirutDate(new Date(visit.end)) < from) return false
    if (to && beirutDate(new Date(visit.start)) > to) return false
    return true
  }

  const upcoming = periods.upcoming.filter(matches).reverse()
  const past = periods.past.filter(matches)
  // A status like Cancelled can move the reader from Upcoming to Past.
  const requested = query.period === 'past' ? 'past' : 'upcoming'
  const period: Period =
    upcoming.length && !past.length
      ? 'upcoming'
      : past.length && !upcoming.length
        ? 'past'
        : requested
  const items = period === 'past' ? past : upcoming
  const totalPages = Math.ceil(items.length / PAGE_SIZE)
  const pageNumber = typeof query.page === 'string' ? Number(query.page) : 1
  const page =
    Number.isSafeInteger(pageNumber) && pageNumber > 0 && pageNumber <= totalPages ? pageNumber : 1
  function href(target: Period) {
    const params = new URLSearchParams({ period: target })
    if (status !== 'all') params.set('status', status)
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    return '/account?' + params
  }
  return {
    from,
    to,
    status,
    period,
    error,
    page,
    totalPages,
    filtered: Boolean(error || from || to || status !== 'all'),
    counts: { upcoming: upcoming.length, past: past.length },
    links: { upcoming: href('upcoming'), past: href('past') },
    bookings: items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
  }
}
