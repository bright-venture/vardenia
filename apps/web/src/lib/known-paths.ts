import { SECTION_PATHS } from '@vardenia/core'

/**
 * Every first path segment the site actually serves.
 *
 * # Why this list has to exist
 *
 * `[locale]/[section]` is a catch-all for single-segment URLs, so `/nonsense`
 * reaches it, fails `sectionForPath`, and calls `notFound()`. That renders the
 * 404 page and returns **200**, which was measured rather than assumed:
 *
 *     /nonsense                    200  (rewritten to /en/nonsense)
 *     /ar/nonsense                 200  (not rewritten at all)
 *     /directory/no-such-listing   200
 *
 * `notFound()` does not set a status in this application. The usual suspect is
 * the middleware rewrite, and it is not the cause: `/ar/nonsense` carries no
 * rewrite header and behaves identically. What is unusual here is that there is
 * no root `app/layout.tsx` at all - `(frontend)` and `(payload)` are route
 * groups with separate root layouts, which Next supports and which changes how
 * the not-found boundary is served.
 *
 * A soft 404 is not cosmetic. A crawler reads the status line, not the words on
 * the page, so every invented URL a scanner probes becomes an indexed page.
 *
 * # What this fixes and what it does not
 *
 * The middleware can decide a single-segment path with no database: either it
 * is one of these, or nothing serves it. That covers what crawlers and
 * vulnerability scanners actually request.
 *
 * It cannot decide `/directory/no-such-listing`, which needs a lookup the
 * middleware has no business doing. Those stay soft until Next resolves the
 * status problem, and that limitation is stated in docs/SECURITY-AUDIT.md
 * rather than papered over here.
 *
 * # Keeping it true
 *
 * The list is checked against the app directory by known-paths.test.ts, so a new
 * top-level route that nobody adds here fails the suite rather than silently
 * becoming a 404.
 */

/** Routes that are not sections and are not locale-prefixed page directories. */
const FIXED_SEGMENTS = [
  'about',
  'account',
  'add-your-business',
  'credits',
  // A restaurant brand and its branches, /brands/<slug> (Task 12).
  'brands',
  'contact',
  // Destination guides, /destinations/<place> (the Byblos page).
  'destinations',
  'directory',
  // Event Staff, the request-form section (18 November 2026).
  'event-staff',
  'faq',
  'legal',
  'magazine',
  // Where businesses book a place in the magazine (19 November 2026).
  'magazine-places',
  'partner',
  'scan',
  'search',
  // The "Did you go?" page a guest opens from the email. lib/attendance.
  'visit',
  // The website-only listing form (7 December 2026).
  'website-listing',
  // The page the owner's QR code opens (visit-confirmation). lib/visit-confirmation.
  'confirm',
  // The page the emailed "Report a problem" link opens (visit-confirmation). lib/attendance.
  'report',
] as const

/**
 * Prefixes the middleware never sees, listed so the test can account for every
 * directory under app/ and not quietly ignore one.
 */
export const UNMATCHED_PREFIXES = [
  'api',
  // Where the middleware sends an unknown path. Excluded from locale routing
  // by the matcher, so it cannot be rewritten into itself.
  'not-found-404',
  'admin',
  'auth',
  'booking',
  // The review submit endpoint, a POST action rather than a page. Excluded from
  // the matcher alongside auth and booking so it is never rewritten into a locale.
  'reviews',
  // The save/unsave endpoint, an action rather than a page. Excluded from the
  // matcher alongside auth and booking, so it is never rewritten into a locale.
  'save',
  // Same-origin magazine PDF delivery, not a localized page.
  'read',
  'g',
  'qr',
  'reports',
  // Booking-fee statements: the staff page, its two form actions and the
  // venue's dispute endpoint, then the printable invoice. None of them a page.
  'billing',
  'invoice',
  'media',
  // The public "add your place" endpoints (a multipart POST and the number
  // picker's JSON), actions rather than pages. Excluded from the matcher.
  'place-submissions',
  // The phone's photo upload for that form (multipart POST). Excluded from the matcher.
  'place-uploads',
  'place-lookup',
  // Task 9's JSON endpoints, actions rather than pages: a public restaurant
  // brand (/brand-data/<slug>) and a partner adding a branch
  // (/partner-data/branches). Under -data prefixes so the page paths
  // /brands/<slug> and /partner/* stay pages. Excluded from the matcher.
  'brand-data',
  'partner-data',
  // The instant search index (JSON, 21 December 2026). Excluded from the matcher.
  'search-index',
] as const

export const KNOWN_SEGMENTS: ReadonlySet<string> = new Set<string>([
  ...SECTION_PATHS,
  ...FIXED_SEGMENTS,
])

/**
 * Is this a single-segment path that nothing serves?
 *
 * Only single segments. A deeper path may be a listing slug or an article, and
 * whether those exist is a question for the page, not for this.
 */
export function isUnknownTopLevelPath(pathname: string, locales: readonly string[]): boolean {
  const segments = pathname.split('/').filter(Boolean)

  // Strip a locale prefix, so /ar/nonsense is judged the same as /nonsense.
  const withoutLocale = locales.includes(segments[0] ?? '') ? segments.slice(1) : segments

  // The homepage, and anything with more than one segment.
  if (withoutLocale.length !== 1) return false

  const segment = withoutLocale[0]
  if (!segment) return false

  // A file, not a page. The matcher already excludes these, but the guard is
  // cheap and this function is exported and testable on its own.
  if (segment.includes('.')) return false

  return !KNOWN_SEGMENTS.has(segment)
}
