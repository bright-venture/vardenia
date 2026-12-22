import { getPayload } from 'payload'
import config from '../../../payload.config'
import {
  canHaveRoomTypes,
  isNightlifeListing,
  isRestaurantListing,
  stayCleaningNights,
} from '@vardenia/core'
import { isWholeProperty, stayConfigOf } from '../../../lib/stay-booking'
import type { OpeningHour } from '../../../lib/hours'
import { eventNightsOf } from '../../../lib/nightlife-config'
import {
  hotelFullNights,
  nightlifeClosedNights,
  restaurantClosedDays,
  takenNights,
} from '../../../lib/taken-nights'
import { withRateLimit } from '../../../lib/rate-limit'

/**
 * The nights a guest house is taken, for the calendar on its listing page
 * (10 December 2026, lib/taken-nights). Since 14 December 2026 also a hotel
 * (nights with no room left, or closed) and a restaurant (closed days, from
 * its hours and holidays), and since 22 December 2026 a nightlife venue (closed
 * nights, with the event nights it closed to bookings): only whole days, never how full a time is. The
 * availability and rooms routes still answer one request at a time.
 *
 * Read-only and rate-limited like /booking/availability. A draft listing, a
 * listing that is not a guest house, and one with booking off all answer as a
 * missing one does, so nothing can be learned from which ids reply.
 */

export const dynamic = 'force-dynamic'

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export const GET = withRateLimit(async (request: Request) => {
  const id = new URL(request.url).searchParams.get('business') ?? ''
  if (!/^\d{1,12}$/.test(id)) return json({ ok: false, reason: 'not-found' }, 404)

  const payload = await getPayload({ config })
  const business = await payload
    .findByID({
      collection: 'businesses',
      id,
      depth: 0,
      overrideAccess: true,
      // Not the three lists (room types, room dates, magazine places): nothing
      // here reads them, and each was a subquery on every call (14 December 2026).
      select: { roomTypeList: false, roomDateList: false, magazinePlaces: false },
      joins: false,
    })
    .catch(() => null)

  if (
    !business ||
    (business as { _status?: string })._status === 'draft' ||
    (business as { booking?: { enabled?: unknown } | null }).booking?.enabled !== true
  ) {
    return json({ ok: false, reason: 'not-found' }, 404)
  }

  const subcategories = (business as { subcategories?: string[] | null }).subcategories ?? []
  // The same order the booking service decides in: a guest house is booked whole first.
  if (isWholeProperty(business)) {
    return json({
      ok: true,
      kind: 'stay',
      ...(await takenNights(
        payload,
        business.id,
        new Date(),
        stayCleaningNights(stayConfigOf(business)),
      )),
    })
  }
  if (canHaveRoomTypes(subcategories)) {
    return json({
      ok: true,
      kind: 'hotel',
      ...(await hotelFullNights(payload, Number(business.id))),
    })
  }
  if (isNightlifeListing(subcategories)) {
    const hours = (business as { openingHours?: OpeningHour[] | null }).openingHours
    return json({
      ok: true,
      kind: 'nightlife',
      ...(await nightlifeClosedNights(payload, business.id, hours, eventNightsOf(business))),
    })
  }
  if (isRestaurantListing(subcategories)) {
    const hours = (business as { openingHours?: OpeningHour[] | null }).openingHours
    return json({
      ok: true,
      kind: 'restaurant',
      ...(await restaurantClosedDays(payload, business.id, hours)),
    })
  }
  return json({ ok: false, reason: 'not-found' }, 404)
})
