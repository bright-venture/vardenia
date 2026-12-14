import { beirutDate, beirutInstant } from './beirut'

/**
 * When the owner may enter the bill for a booking.
 *
 * A restaurant table (and any booking on one Beirut day): from its start, as
 * decided on 10 December 2026, because guests pay and leave before the booked
 * end and the QR scan has to happen while they are still there.
 *
 * A stay (hotel or guest house, 14 December 2026): from the morning of the
 * check-out day, Beirut time, so the bill covers the whole stay and is entered
 * at check-out, while the guest can still scan the QR. A stay is a booking that
 * spans at least one night and has no restaurant duration tag (only the
 * restaurant path sets `durationMode`, so a late table past midnight stays a
 * table).
 *
 * Null when the start cannot be read; callers treat that as "not open", the
 * safe direction.
 */
export function billOpensAt(row: {
  start?: string | Date | null
  end?: string | Date | null
  durationMode?: string | null
}): Date | null {
  const start = row.start ? new Date(row.start) : null
  if (!start || !Number.isFinite(start.getTime())) return null
  if (row.durationMode) return start
  const end = row.end ? new Date(row.end) : null
  if (!end || !Number.isFinite(end.getTime())) return start
  const checkOutDay = beirutDate(end)
  if (checkOutDay <= beirutDate(start)) return start
  return beirutInstant(checkOutDay, '00:00') ?? start
}

/** Whether the bill can be entered now (see billOpensAt). */
export function billIsOpen(
  row: Parameters<typeof billOpensAt>[0],
  now: Date = new Date(),
): boolean {
  const opens = billOpensAt(row)
  return opens !== null && opens.getTime() <= now.getTime()
}
