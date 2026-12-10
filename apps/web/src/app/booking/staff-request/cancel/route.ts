import { headers as nextHeaders } from 'next/headers'
import { getPayload } from 'payload'
import config from '../../../../payload.config'
import { CUSTOMER_COLLECTION } from '../../../../access/index'
import { RATE_LIMIT, withRateLimit } from '../../../../lib/rate-limit'
import { reportError } from '../../../../lib/report'
import { STAFF_REQUEST_CANCELLABLE } from '../../../../collections/StaffRequests'

/**
 * A guest cancels their own Event Staff request (10 December 2026,
 * docs/EVENT-STAFF-PRD.md D2), from their account page.
 *
 * Only while the team has not settled it: New or Contacted. A Confirmed
 * request may already have staff booked for it, so it goes through the team,
 * like a Declined one, which needs nothing. The team is emailed by the
 * collection's hook (hooks/notifyStaffRequestChange).
 *
 * Found by reference AND the signed-in guest, so one guest can never reach
 * another's request; any miss is the same 404.
 */

export const dynamic = 'force-dynamic'

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export const POST = withRateLimit(
  async (request: Request) => {
    const body = (await request.json().catch(() => null)) as { reference?: unknown } | null
    const reference = typeof body?.reference === 'string' ? body.reference.trim().slice(0, 20) : ''
    if (!reference) return json({ ok: false, code: 'bad-request' }, 400)

    const payload = await getPayload({ config })
    const auth = await payload
      .auth({ headers: await nextHeaders() })
      .catch(() => ({ user: null }) as { user: null })
    const customer = auth.user
    if (!customer || customer.collection !== CUSTOMER_COLLECTION) {
      return json({ ok: false, code: 'signed-out' }, 401)
    }

    const found = await payload.find({
      collection: 'staff-requests',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      where: {
        and: [{ reference: { equals: reference } }, { customer: { equals: customer.id } }],
      },
      select: { status: true },
    })
    const doc = found.docs[0] as { id: number; status?: string } | undefined
    if (!doc) return json({ ok: false, code: 'not-found' }, 404)
    if (doc.status === 'cancelled') return json({ ok: true, status: 'cancelled' })
    if (!STAFF_REQUEST_CANCELLABLE.includes(String(doc.status))) {
      return json({ ok: false, code: 'not-cancellable' }, 409)
    }

    try {
      await payload.update({
        collection: 'staff-requests',
        id: doc.id,
        overrideAccess: true,
        data: { status: 'cancelled' },
      })
    } catch (error) {
      await reportError(error, { source: 'staff-request.cancel', extra: { reference } })
      return json({ ok: false, code: 'error' }, 500)
    }
    return json({ ok: true, status: 'cancelled' })
  },
  RATE_LIMIT.WRITE_PER_WINDOW,
  { action: 'staff-request', perAccount: true },
)
