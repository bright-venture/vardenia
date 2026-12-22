import { addDays, beirutInstant } from './beirut'
import type { OpeningHour } from './hours'
import { lastRestaurantStart, restaurantBookingInterval } from './restaurant-booking'

/**
 * The arrival times a nightlife venue takes on one night (22 December 2026),
 * so a guest picks from them instead of typing a time that is refused after
 * four steps. Every half hour from 06:00 to 05:30, kept when the booking
 * service would keep it: the same opening-session rule
 * (restaurantBookingInterval), the same last booking and the same notice. In the order of the night,
 * so 01:00 comes after 23:00 and is still the night that was picked.
 *
 * Null when the venue lists no hours: any time may be asked for then.
 */
export function nightTimesFor({
  hours,
  night,
  leadTimeMinutes,
  lastBookingMinutes,
  now,
}: {
  hours: OpeningHour[] | null | undefined
  /** YYYY-MM-DD, the evening. */
  night: string
  leadTimeMinutes: number
  /** How long before closing the last booking may start; unset is an hour. */
  lastBookingMinutes?: number | undefined
  /** Null while the page is not running in a browser yet: no time is dropped as too soon. */
  now: number | null
}): string[] | null {
  if (!Array.isArray(hours) || hours.length === 0) return null
  const out: string[] = []
  for (let n = 0; n < 48; n++) {
    const minutes = (NIGHT_ENDS + n * 30) % 1440
    const time = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
    const start = beirutInstant(isAfterMidnight(time) ? addDays(night, 1) : night, time)
    if (!start || !restaurantBookingInterval(hours, start, '2h')) continue
    const last = lastRestaurantStart(hours, start, lastBookingMinutes)
    if (last && start.getTime() > last.getTime()) continue
    if (now !== null && start.getTime() - now < leadTimeMinutes * 60_000) continue
    out.push(time)
  }
  return out
}

/** 06:00 in minutes: the night ends then (core nightOf). */
const NIGHT_ENDS = 6 * 60

/** The small hours, which belong to the evening before. */
export const isAfterMidnight = (time: string): boolean => time < '06:00'

/** The wanted time when it is offered, else the next one that night, else the last. */
export function nearestTime(times: readonly string[], wanted: string): string {
  const rank = (time: string) => (isAfterMidnight(time) ? `1${time}` : `0${time}`)
  return times.find((time) => rank(time) >= rank(wanted)) ?? times[times.length - 1] ?? ''
}
