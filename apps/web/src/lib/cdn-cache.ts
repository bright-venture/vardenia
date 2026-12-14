/**
 * Lets Netlify's CDN keep the directory and the section pages for a few
 * minutes, instead of building them again for every visit.
 *
 * Both pages read their filters from the address (`?area=…&open=1`), and a
 * page that reads `searchParams` is built per request: Next sends `private,
 * no-store`, so every view of /directory or /stay ran a function. Measured on
 * 5 November 2026, those were the only browsed pages answering `no-store`; the
 * home page and the listings are already stored.
 *
 * Nothing on them depends on who is looking: no session, no saved places (the
 * account pages are the ones that read a sign-in, lib/session). So one copy
 * serves everyone, kept per full address with `Netlify-Vary: query`, so each
 * filter combination is its own copy and never another's.
 *
 * Five minutes, and five more served while a fresh copy is built behind it: a
 * listing changed in the admin shows here within about ten minutes, which is
 * the price of not rebuilding the page on every view. Browsers are not asked
 * to keep anything (`Cache-Control` is untouched); only the CDN is.
 *
 * The paths are spelled out because next.config cannot import the workspace
 * packages that hold them; cdn-cache.test.ts checks they match SECTIONS and
 * LOCALES, so a new section or language cannot be left out unnoticed.
 */

/**
 * Every section but Weddings: since 14 December 2026 its page is the wedding
 * planner form, which shows the signed-in guest's name and email, so a saved
 * copy would hand one guest's details to the next visitor. It must never be
 * kept by the CDN (cdn-cache.test checks it).
 */
export const UNCACHED_SECTION_PATHS = ['weddings'] as const

export const CACHED_SECTION_PATHS = [
  'stay',
  'eat-and-drink',
  'experiences',
  'lifestyle',
  'getting-around',
  'services',
  'other',
] as const

/** Every locale but English, which has no prefix. */
export const PREFIXED_LOCALES = ['ar', 'fr', 'es', 'pt', 'ru', 'zh', 'hi', 'bn', 'ur'] as const

export const CDN_CACHE_VALUE = 'public, durable, s-maxage=300, stale-while-revalidate=300'

/**
 * The long window (14 December 2026, the performance audit). Past five minutes
 * a page used to be rebuilt while the visitor waited, and on a quiet site that
 * meant waking the server: 0.9 to 1.7 s warm, several seconds cold. Now the
 * saved copy is served at once for up to a day while a fresh one is built
 * behind it, so a change still shows on the visit after next, and a visitor
 * never waits for a rebuild.
 *
 * Not for an address with `open` (Open now, which depends on the clock) or
 * `date` (a trip, which depends on live bookings): those keep the short window.
 */
export const CDN_CACHE_LONG_VALUE = 'public, durable, s-maxage=300, stale-while-revalidate=86400'

/** Query keys whose answer changes with the clock or with bookings. */
export const LIVE_QUERY_KEYS = ['open', 'date'] as const

const HEADERS = [
  { key: 'Netlify-CDN-Cache-Control', value: CDN_CACHE_VALUE },
  { key: 'Netlify-Vary', value: 'query' },
]

const LONG_HEADERS = [{ key: 'Netlify-CDN-Cache-Control', value: CDN_CACHE_LONG_VALUE }]

/** Matches only when none of the live keys is in the address. */
const WITHOUT_LIVE_KEYS = LIVE_QUERY_KEYS.map((key) => ({ type: 'query' as const, key }))

/**
 * `en` belongs in the prefixed pattern too, although English addresses have no
 * prefix. The proxy rewrites /stay to /en/stay inside the server, and on
 * Netlify these rules are matched against the rewritten address: with `en`
 * left out, every English view of the directory and the sections was built
 * afresh (`fwd=bypass`) while the French ones were served from the CDN, which
 * is how it showed up on 16 November 2026. `next start` matches the address
 * as requested, so the unprefixed rule stays for local runs.
 */
export function cdnCacheHeaders() {
  const paths = ['directory', ...CACHED_SECTION_PATHS]
  const locales = ['en', ...PREFIXED_LOCALES].join('|')
  // Next applies every matching rule in order, and a later rule's value wins
  // for the same header: so the long window replaces the short one unless the
  // address carries a live key.
  return paths.flatMap((path) =>
    [`/${path}`, `/:locale(${locales})/${path}`].flatMap((source) => [
      { source, headers: HEADERS },
      { source, missing: WITHOUT_LIVE_KEYS, headers: LONG_HEADERS },
    ]),
  )
}
