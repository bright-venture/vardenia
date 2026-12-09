import { headers as nextHeaders } from 'next/headers'
import { getPayload } from 'payload'
import config from '../../../payload.config'
import { CUSTOMER_COLLECTION } from '../../../access/index'
import { checkReviewEligibility } from '../../../lib/review-service'
import { withRateLimit } from '../../../lib/rate-limit'
import { reportError } from '../../../lib/report'

/**
 * May the signed-in reader review this listing? (restaurant booking Task 12, N3)
 *
 * The listing page is prerendered and shared by every reader, so it cannot ask
 * the session itself without becoming dynamic (and a per-user answer must never
 * sit in a cached page). The review form is a client island that calls this
 * after the page loads: the answer is per request, `no-store`, and decided by the
 * same rule /reviews applies on submit (lib/review-service), so the form is never
 * offered to a guest the submit would refuse. The route stays the authority; this
 * only decides whether to show the form.
 *
 * Answers `{ eligible: true }`, or `{ eligible: false, code }` with the reason.
 */

export const dynamic = 'force-dynamic'

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export const GET = withRateLimit(async (request: Request) => {
  const business = Number(new URL(request.url).searchParams.get('business'))
  if (!Number.isInteger(business) || business <= 0) {
    return json({ eligible: false, code: 'invalid' }, 400)
  }

  const payload = await getPayload({ config })
  const auth = await payload
    .auth({ headers: await nextHeaders() })
    .catch(() => ({ user: null }) as { user: null })

  const customer = auth.user
  if (!customer) return json({ eligible: false, code: 'signed-out' }, 401)
  if (customer.collection !== CUSTOMER_COLLECTION) {
    return json({ eligible: false, code: 'not-a-customer' }, 403)
  }

  const customerId = Number(customer.id)
  if (!Number.isInteger(customerId)) return json({ eligible: false, code: 'error' }, 500)

  try {
    const verdict = await checkReviewEligibility({ payload, businessId: business, customerId })
    return verdict.ok ? json({ eligible: true }) : json({ eligible: false, code: verdict.code })
  } catch (error) {
    await reportError(error, {
      source: 'review.eligibility',
      path: '/reviews/eligibility',
      group: 'review.eligibility.unexpected',
      extra: { business },
    })
    return json({ eligible: false, code: 'error' }, 500)
  }
})
