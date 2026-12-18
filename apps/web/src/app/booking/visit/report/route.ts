import { headers as nextHeaders } from 'next/headers'
import { getPayload } from 'payload'
import { isLocale, type Locale } from '@vardenia/i18n'
import config from '../../../../payload.config'
import { CUSTOMER_COLLECTION } from '../../../../access/index'
import { siteOrigin } from '../../../../lib/auth-email'
import { RATE_LIMIT, withRateLimit } from '../../../../lib/rate-limit'
import { reportError } from '../../../../lib/report'
import { reportProblem, type ReportOutcome } from '../../../../lib/visit-confirmation'

/**
 * The guest's "Report a problem" after a recorded visit.
 *
 *   POST /booking/visit/report   { token }  (JSON, from the scan screen)
 *                                token, locale  (form, from /report/<token>)
 *
 * The token is the emailed attendance token (no sign-in needed) or, from the
 * scan screen, the visit token together with the booking's own signed-in
 * customer (reportProblem decides). The customer is read from the session, never
 * from the body. A form post answers with a redirect back to the report page.
 */

export const dynamic = 'force-dynamic'

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

const STATUS_FOR: Record<ReportOutcome, number> = {
  recorded: 200,
  already: 200,
  closed: 409,
  invalid: 400,
  'not-found': 404,
}

export const POST = withRateLimit(
  async (request: Request) => {
    const isJson = (request.headers.get('content-type') ?? '').includes('application/json')
    let token: unknown
    let reason: unknown
    let amount: unknown
    let rawLocale = 'en'
    if (isJson) {
      const body = (await request.json().catch(() => null)) as {
        token?: unknown
        reason?: unknown
        amount?: unknown
      } | null
      token = body?.token
      reason = body?.reason
      amount = body?.amount
    } else {
      const form = await request.formData().catch(() => null)
      token = form?.get('token')
      rawLocale = String(form?.get('locale') ?? 'en')
      reason = form?.get('reason') ?? undefined
      // A guest may type a comma for the decimal point.
      const typed = String(form?.get('amount') ?? '')
        .trim()
        .replace(',', '.')
      amount = typed === '' ? undefined : Number(typed)
    }
    if (typeof token !== 'string' || token.length === 0 || token.length > 200) {
      return isJson
        ? json({ ok: false, message: 'Expected a token.' }, 400)
        : new Response('Not found.', { status: 404 })
    }
    const locale: Locale = isLocale(rawLocale) ? rawLocale : 'en'

    let outcome: ReportOutcome | 'error' = 'error'
    try {
      const payload = await getPayload({ config })
      const auth = await payload
        .auth({ headers: await nextHeaders() })
        .catch(() => ({ user: null }) as { user: null })
      const customerId =
        auth.user && auth.user.collection === CUSTOMER_COLLECTION ? Number(auth.user.id) : NaN
      outcome = await reportProblem({
        payload,
        token,
        reason,
        amount,
        ...(Number.isInteger(customerId) ? { customerId } : {}),
        now: new Date(),
      })
    } catch (error) {
      // No token in the report: it names a booking's report link.
      await reportError(error, { source: 'visit.report', path: '/booking/visit/report' })
    }

    if (isJson) {
      if (outcome === 'error') return json({ ok: false, outcome }, 500)
      return json(
        { ok: outcome === 'recorded' || outcome === 'already', outcome },
        STATUS_FOR[outcome],
      )
    }
    const prefix = locale === 'en' ? '' : `/${locale}`
    return Response.redirect(`${siteOrigin()}${prefix}/report/${token}?done=${outcome}`, 303)
  },
  RATE_LIMIT.WRITE_PER_WINDOW,
  { action: 'visit-report', perAccount: true },
)
