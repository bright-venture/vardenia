import { getPayload } from 'payload'
import config from '../../../payload.config'
import { expireUnansweredBookings, isSchedulerRequest } from '../../../lib/booking-expiry'
import { reportError } from '../../../lib/report'
import { chaseStayRequests } from '../../../lib/stay-requests'

/**
 * Declines the requests nobody answered before their time. Called every hour
 * by netlify/functions/expire-bookings.mts; see lib/booking-expiry.
 *
 * Not a page and not for people: anything without the scheduler's secret gets
 * a 404, so the endpoint does not even confirm it exists.
 */

export const dynamic = 'force-dynamic'

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export async function POST(request: Request) {
  if (!isSchedulerRequest(request.headers.get('authorization'))) {
    return new Response('Not found.', { status: 404 })
  }

  try {
    const payload = await getPayload({ config })
    const result = await expireUnansweredBookings(payload)
    if (result.failed > 0) {
      await reportError(new Error(`${result.failed} unanswered booking(s) could not be declined`), {
        source: 'booking.expire',
        level: 'warning',
        extra: { ...result },
      })
    }
    // Hotels: a reminder at 24 hours, a release at 48 (lib/stay-requests). Guest houses are declined at 24 hours above.
    const stays = await chaseStayRequests(payload).catch(async (error) => {
      await reportError(error, { source: 'booking.stay-requests', level: 'warning' })
      return null
    })
    return json({ ok: true, ...result, ...(stays ? { stays } : {}) })
  } catch (error) {
    await reportError(error, { source: 'booking.expire', path: '/booking/expire' })
    return json({ ok: false }, 500)
  }
}
