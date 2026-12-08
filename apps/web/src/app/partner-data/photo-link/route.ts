import { getPayload } from 'payload'
import config from '../../../payload.config'
import { BUSINESS_USER_COLLECTION, ownedBusinessIds } from '../../../access/index'
import { sameOrigin } from '../../../lib/billing-auth'
import { openOwnerPhotoLink } from '../../../lib/partner-photos'
import { withRateLimit } from '../../../lib/rate-limit'
import { reportError } from '../../../lib/report'

/**
 * "Add photos now" in the partner dashboard's photo step (8 December 2026):
 * `POST /partner-data/photo-link` with `{ businessId, locale }`, answered with
 * the address of the phone upload page for that listing (lib/partner-photos).
 *
 * Same door as /partner-data/branches: rate limit, same origin, JSON, then a
 * partner account (401 signed out, 403 any other account), then the listing
 * must be one of theirs (404 otherwise, so nothing about other listings is
 * told) and still need photos (409).
 */

export const dynamic = 'force-dynamic'

/** Each press ends the previous link, so a loop is only noise; this stops it. */
const PHOTO_LINKS_PER_WINDOW = 10

const MAX_BODY_BYTES = 1024

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export const POST = withRateLimit(
  async (request: Request) => {
    if (!sameOrigin(request)) {
      return json({ ok: false, message: 'Cross-site request refused.' }, 403)
    }
    if (!(request.headers.get('content-type') ?? '').toLowerCase().includes('application/json')) {
      return json({ ok: false, message: 'Send the request as JSON.' }, 415)
    }

    const payload = await getPayload({ config })
    const { user } = await payload
      .auth({ headers: request.headers })
      .catch(() => ({ user: null }) as { user: null })
    if (!user) return json({ ok: false, message: 'Please sign in to your partner account.' }, 401)
    if (user.collection !== BUSINESS_USER_COLLECTION) {
      return json({ ok: false, message: 'Only a partner account can add photos here.' }, 403)
    }

    const raw = await request.text().catch(() => '')
    if (raw.length > MAX_BODY_BYTES) {
      return json({ ok: false, message: 'That request is too large.' }, 413)
    }
    let body: { businessId?: unknown; locale?: unknown }
    try {
      body = JSON.parse(raw) as typeof body
    } catch {
      return json({ ok: false, message: 'Send the request as JSON.' }, 400)
    }
    const businessId = Number(body?.businessId)
    if (!Number.isInteger(businessId) || businessId <= 0) {
      return json({ ok: false, code: 'bad-input', message: 'Choose a listing.' }, 400)
    }
    const locale = body?.locale === 'ar' ? 'ar' : 'en'

    try {
      const outcome = await openOwnerPhotoLink({
        payload,
        businessIds: ownedBusinessIds(user),
        businessId,
        locale,
      })
      if (!outcome.ok) {
        return json(
          {
            ok: false,
            code: outcome.code,
            message:
              outcome.code === 'not-needed'
                ? 'This listing already has its photos.'
                : 'That listing was not found among yours.',
          },
          outcome.status,
        )
      }
      return json({ ok: true, url: outcome.url })
    } catch (error) {
      await reportError(error, { source: 'partner.photo-link', extra: { businessId } })
      return json({ ok: false, message: 'We could not open the photo page. Try again.' }, 500)
    }
  },
  PHOTO_LINKS_PER_WINDOW,
  { shared: true },
)
