import { isLocale } from '@vardenia/i18n'
import { hiddenPages } from '../../../../../../../lib/hidden-pages'
import { findIssueBySlug, findListingsInIssue } from '../../../../../../../lib/issues'
import { ISSUE_PLACES_FIRST, issueRegions, placeCard } from '../../../../../../../lib/issue-places'

/**
 * The places of one region of an issue after the first few, for the "Show all"
 * button (components/magazine/MoreIssuePlaces).
 *
 * Saved like the issue page: built once, kept a day, and cleared by the same
 * tags when a listing, a QR code or a photo changes. Language and region are in
 * the path, so each has its own saved copy.
 */
export const revalidate = 86400
export const dynamic = 'force-static'
export const generateStaticParams = () => []

const missing = () => Response.json({ ok: false }, { status: 404 })

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string; locale: string; region: string }> },
) {
  const { slug, locale, region } = await params
  if (!isLocale(locale)) return missing()
  if ((await hiddenPages()).includes('magazine-issues')) return missing()
  const issue = await findIssueBySlug(slug, locale)
  if (!issue) return missing()
  const found = issueRegions(slug, await findListingsInIssue(issue.id, locale)).find(
    (entry) => entry.slug === region,
  )
  if (!found) return missing()
  return Response.json({
    ok: true,
    places: found.listings.slice(ISSUE_PLACES_FIRST).map(placeCard),
  })
}
