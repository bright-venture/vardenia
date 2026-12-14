import { getPayload } from 'payload'
import config from '../../../payload.config'
import { stayCleaningNights } from '@vardenia/core'
import { isWholeProperty, stayConfigOf } from '../../../lib/stay-booking'
import { takenNights } from '../../../lib/taken-nights'
import { withRateLimit } from '../../../lib/rate-limit'

/**
 * The nights a guest house is taken, for the calendar on its listing page
 * (10 December 2026, lib/taken-nights). Guest houses only: a restaurant or
 * hotel calendar would say more about a business than its guests need, and
 * the availability route still answers those one slot at a time.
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
    !isWholeProperty(business) ||
    (business as { booking?: { enabled?: unknown } | null }).booking?.enabled !== true
  ) {
    return json({ ok: false, reason: 'not-found' }, 404)
  }

  return json({
    ok: true,
    ...(await takenNights(
      payload,
      business.id,
      new Date(),
      stayCleaningNights(stayConfigOf(business)),
    )),
  })
})
