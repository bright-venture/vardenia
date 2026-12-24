import type { MetadataRoute } from 'next'
import { isIndexingAllowed } from '../lib/indexing'

/**
 * Link crawlers of two SEO tools, asked to stay away (24 December 2026).
 *
 * On 23 December they made about 5,000 of the site's 9,500 requests, reading
 * every listing in ten languages, nearly all of it rendered on the server. They
 * feed the Semrush and SE Ranking backlink reports, not a search engine:
 * Google and Bing have their own crawlers and are not affected.
 */
const SEO_TOOL_BOTS = ['SemrushBot', 'SERankingBacklinksBot']

/**
 * What crawlers may and may not visit.
 *
 * The disallow list is not about secrecy - access control does that, and `/admin`
 * already refuses anonymous requests. It is about not wasting a crawler's budget
 * and not letting the wrong pages compete in search results:
 *
 *  - `/admin` and `/api` are Payload's. Nothing there belongs in an index.
 *  - `/g/` are the printed QR redirects. Every one is a 302 to a page already in
 *    the sitemap, so crawling them indexes nothing new and inflates scan counts
 *    with traffic that is not readers.
 *  - `/qr/` serves code images and the staff print sheet.
 *  - `/scan/` are the fallbacks a broken code lands on. They are a safety net,
 *    not content, and a "we could not find that code" page ranking for the brand
 *    would be embarrassing.
 *
 * Public collections use clean paths such as /stay and /stay/page/2.
 */
export default function robots(): MetadataRoute.Robots {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '')

  /**
   * Held back until the directory has something in it. See lib/indexing.
   *
   * The sitemap is withheld too. Leaving it advertised would be inviting a
   * crawler to the exact list of pages we are asking it not to take, and the
   * sitemap is generated from the database, so right now it is a list of almost
   * nothing.
   *
   * Note this is the weaker half of the mechanism, not the whole of it.
   * `Disallow` stops a page being *fetched*, which also stops the `noindex` on
   * it being read - and a URL that is linked from somewhere else can still be
   * listed on the strength of that link alone. The `noindex` metadata is what
   * actually keeps pages out of the index; this saves crawl budget and states
   * the intent. Both are emitted because they fail in different directions.
   */
  if (!isIndexingAllowed()) {
    return {
      rules: [{ userAgent: '*', disallow: '/' }],
      host: base,
    }
  }

  /**
   * # No address with a query string, and no sign-in pages
   *
   * On 14 November 2026 GPTBot asked for 52,900 addresses in a day, and
   * Amazonbot 36,100 in the week: every combination of a section's filters,
   * regions and page numbers, in ten languages, plus the sign-in page once
   * per listing through the Save button. Each one was a page rendered on
   * the server, and together they were nearly all of the Netlify bill.
   *
   * Clean pagination stays accessible while `/*?` blocks filter combinations,
   * trip dates and Next's `_rsc` fetches. `/_next/` stays open: the optimised
   * images are fetched with a query string, and the longer rule wins.
   */
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/_next/'],
        disallow: [
          '/admin',
          '/api/',
          '/g/',
          '/qr/',
          '/reports/',
          '/scan/',
          '/*?',
          '/account/',
          '/*/account/',
        ],
      },
      { userAgent: SEO_TOOL_BOTS, disallow: '/' },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  }
}
