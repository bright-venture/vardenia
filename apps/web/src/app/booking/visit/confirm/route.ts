import { headers as nextHeaders } from 'next/headers'
import { getPayload } from 'payload'
import config from '../../../../payload.config'
import { CUSTOMER_COLLECTION } from '../../../../access/index'
import { RATE_LIMIT, withRateLimit } from '../../../../lib/rate-limit'
import { reportError } from '../../../../lib/report'
import { confirmVisit } from '../../../../lib/visit-confirmation'

/**
 * The guest's scan: POST { token } records the visit.
 *
 * Needs the booking's own signed-in customer; a signed-out caller (or a link
 * preview, which never POSTs) changes nothing. Idempotent: a second call answers
 * `already` without writing.
 */

export const dynamic = 'force-dynamic'

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

const STATUS_FOR = {
  invalid: 400,
  'not-yours': 403,
  stale: 409,
  'not-awaiting': 409,
  error: 500,
} as const

export const POST = withRateLimit(
  async (request: Request) => {
    let body: unknown
    try {
      body = await request.json()
    } catch {
      return json({ ok: false, message: 'Expected a JSON body.' }, 400)
    }
    const token = (body as { token?: unknown } | null)?.token
    if (typeof token !== 'string' || token.length === 0 || token.length > 200) {
      return json({ ok: false, code: 'invalid' }, 400)
    }

    const payload = await getPayload({ config })
    const auth = await payload
      .auth({ headers: await nextHeaders() })
      .catch(() => ({ user: null }) as { user: null })
    const customer = auth.user
    if (!customer || customer.collection !== CUSTOMER_COLLECTION) {
      return json({ ok: false, code: 'signed-out' }, 401)
    }
    const customerId = Number(customer.id)
    if (!Number.isInteger(customerId)) return json({ ok: false, code: 'error' }, 500)

    try {
      const outcome = await confirmVisit({ payload, token, customerId, now: new Date() })
      if (!outcome.ok) return json(outcome, STATUS_FOR[outcome.code])
      return json(outcome)
    } catch (error) {
      await reportError(error, { source: 'visit.confirm', path: '/booking/visit/confirm' })
      return json({ ok: false, code: 'error' }, 500)
    }
  },
  RATE_LIMIT.WRITE_PER_WINDOW,
  { action: 'visit-confirm', perAccount: true },
)
