import { getPayload } from 'payload'
import config from '../../../../payload.config'
import { isSchedulerRequest } from '../../../../lib/booking-expiry'
import { reportError } from '../../../../lib/report'
import { afterVisitBillingEnabled } from '../../../../lib/feature-flags'
import { autoCompleteVisits } from '../../../../lib/visit-confirmation'

/**
 * Completes the visits whose guest never scanned, 24 hours after the bill was
 * entered. Called every 15 minutes by netlify/functions/auto-complete-visits.mts;
 * see autoCompleteVisits in lib/visit-confirmation.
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
  // The bill flow is hidden (lib/feature-flags): the job knocks and does nothing.
  if (!afterVisitBillingEnabled()) return json({ ok: true, skipped: true })

  try {
    const payload = await getPayload({ config })
    const result = await autoCompleteVisits(payload)
    if (result.failed > 0) {
      await reportError(new Error(`${result.failed} visit(s) could not be auto-completed`), {
        source: 'visit.auto-complete',
        level: 'warning',
        extra: { ...result },
      })
    }
    return json({ ok: true, ...result })
  } catch (error) {
    await reportError(error, {
      source: 'visit.auto-complete',
      path: '/booking/visit/auto-complete',
    })
    return json({ ok: false }, 500)
  }
}
