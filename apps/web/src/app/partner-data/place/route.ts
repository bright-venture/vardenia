import { NextResponse, type NextRequest } from 'next/server'
import { getPayload } from 'payload'
import config from '../../../payload.config'
import { BUSINESS_USER_COLLECTION, ownedBusinessIds } from '../../../access/index'
import { PLACE_COOKIE, pickPlace, safeNext } from '../../../lib/partner-place'

/**
 * GET /partner-data/place?id=<listing>&next=<dashboard path>: choose which of
 * the signed-in owner's places the dashboard shows (lib/partner-place), then
 * go back to the tab the owner was on.
 *
 * Only a place the owner manages is stored; `next` must be a dashboard path
 * on this site (no open redirect). A choice only changes what the owner's own
 * pages show, so a plain link is enough.
 */
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const next = safeNext(url.searchParams.get('next'))
  const response = NextResponse.redirect(new URL(next, url.origin), 303)

  const payload = await getPayload({ config })
  const auth = await payload.auth({ headers: request.headers }).catch(() => ({ user: null }))
  const user = auth.user
  if (!user || user.collection !== BUSINESS_USER_COLLECTION) return response

  const chosen = pickPlace(ownedBusinessIds(user), url.searchParams.get('id') ?? undefined)
  if (chosen !== null && chosen === url.searchParams.get('id')) {
    response.cookies.set(PLACE_COOKIE, chosen, {
      httpOnly: true,
      sameSite: 'lax',
      secure: url.protocol === 'https:',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    })
  }
  return response
}
