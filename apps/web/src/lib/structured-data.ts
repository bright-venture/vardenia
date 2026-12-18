import { LOCALES, type Locale } from '@vardenia/i18n'
import { townLabel, websiteRegionLabel } from './labels'
import { isSeedTitleArt, resolvePhotograph, type MediaField } from './media'
import { LINKTREE_URL } from './contact'
import { localizedPath } from './seo'
import { isPreviewBusiness } from './review-listing'
import { articleSummary } from './plain-text'
import {
  hasUnverifiedKind,
  listingKind,
  listingSearch,
  localizedListingSeo,
} from './listing-search'
import { isValidTime } from './hours'

/** The publisher, named once, so markup and the organisation block agree. */
const SITE_NAME = 'Vardenia'

/**
 * Schema.org markup, emitted as JSON-LD.
 *
 * A crawler reading a listing page sees prose. This tells it, in a format it
 * parses directly, that the page is about a *hotel*, at *these coordinates*,
 * open *these hours*. That is what produces the rich results - hours, map
 * pin - that make a directory listing worth having. No price band: listings
 * show no prices (decided 10 November 2026).
 *
 * Everything here is built from fields that already exist. Nothing is inferred
 * or invented: a listing with no address produces no `address` block rather than
 * an empty one, because structured data that overstates what you know is worse
 * than none. Google penalises markup that disagrees with the page.
 *
 * `telephone`, `email` and `sameAs` used to be here and were removed when the
 * contact fields went (bookings and enquiries went through Vardenia). Listings
 * have public contact details again (the `contact` group, shown on the page by
 * components/listing/ListingExtras), and they are still deliberately left out of
 * this markup: declaring them is a separate SEO and privacy decision for the
 * owner. `sameAs` is how Google ties a listing to the business as a real-world
 * entity, so it is worth revisiting.
 */

const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '')
const publisher = {
  '@type': 'Organization',
  '@id': `${SITE}/#organization`,
  name: SITE_NAME,
  url: SITE,
}
const website = { '@type': 'WebSite', '@id': `${SITE}/#website`, name: SITE_NAME, url: SITE }
const magazine = {
  '@type': 'Periodical',
  '@id': `${SITE}/magazine#publication`,
  name: SITE_NAME,
  url: `${SITE}/magazine`,
}

/**
 * Vardenia's categories mapped onto schema.org types.
 *
 * More specific is better - `Hotel` earns richer treatment than `LocalBusiness`
 * - but only where the mapping is actually true. `hospitality` covers resorts,
 * guest houses and chalets as well as hotels, so it maps to `LodgingBusiness`
 * rather than claiming every one of them is a `Hotel`.
 */
const SCHEMA_TYPE: Record<string, string> = {
  hospitality: 'LodgingBusiness',
  'food-and-beverage': 'FoodEstablishment',
  tourism: 'TouristAttraction',
  weddings: 'LocalBusiness',
  lifestyle: 'LocalBusiness',
  transportation: 'LocalBusiness',
}

const DAY_NAMES: Record<string, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
}

type Json = Record<string, unknown>

/** Drops empty values, so no property is ever emitted with nothing behind it. */
function compact(obj: Json): Json {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => {
      if (v === null || v === undefined || v === '') return false
      if (Array.isArray(v) && v.length === 0) return false
      return true
    }),
  )
}

/**
 * The page's canonical URL, from the same rule the canonical tag uses.
 *
 * This prefixed `/ar` and nothing else, so on the eight newer languages the
 * structured data told search engines the page lived at the English URL while
 * its own canonical tag said otherwise. Two signals on one page that disagree
 * are two signals ignored.
 */
function absolute(path: string, locale: Locale): string {
  return `${SITE}${localizedPath(path, locale)}`
}

function imageUrl(media: MediaField): string | undefined {
  if (isSeedTitleArt(media)) return undefined
  const image = resolvePhotograph(media, 'hero')
  if (!image) return undefined
  try {
    const url = new URL(image.src, SITE)
    return ['https:', 'http:'].includes(url.protocol) ? url.href : undefined
  } catch {
    return undefined
  }
}

export type Breadcrumb = { name: string; path: string }

export function breadcrumbSchema(items: Breadcrumb[], locale: Locale): Json {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(({ name, path }, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name,
      item: absolute(path, locale),
    })),
  }
}

export function websiteSchema(): Json {
  return { '@context': 'https://schema.org', ...website, publisher, inLanguage: LOCALES }
}

export function pageSchema({
  path,
  locale,
  name,
  description,
  type = 'WebPage',
  questions,
}: {
  path: string
  locale: Locale
  name: string
  description?: string
  type?: 'CollectionPage' | 'AboutPage' | 'ContactPage' | 'WebPage'
  questions?: { heading: string; body: string[] }[]
}): Json {
  const url = absolute(path, locale)
  const page = {
    '@context': 'https://schema.org',
    '@type': type,
    '@id': `${url}#webpage`,
    url,
    name,
    description,
    inLanguage: locale,
    isPartOf: website,
    publisher,
  }
  if (questions?.length) {
    return {
      ...page,
      '@type': 'FAQPage',
      mainEntity: questions.map(({ heading, body }) => ({
        '@type': 'Question',
        name: heading,
        acceptedAnswer: {
          '@type': 'Answer',
          // Match the visible link label in ContentPage, including when its link is hidden.
          text: body.join('\n\n').replace(/\[([^\]]+)\]\(\/add-your-business\)/gu, '$1'),
        },
      })),
    }
  }
  if (type === 'AboutPage') return { ...page, mainEntity: publisher }
  if (path === '/magazine') return { ...page, mainEntity: magazine }
  return page
}

interface OpeningHour {
  day?: string | null
  opens?: string | null
  closes?: string | null
  closed?: boolean | null
}

/**
 * Closed days are emitted explicitly with identical opens and closes, which is
 * how schema.org expresses "shut" - omitting the day would read as "hours
 * unknown", and a reader turning up on a Monday to a closed restaurant is
 * exactly the failure this data is supposed to prevent.
 */
function openingHours(hours: OpeningHour[] | null | undefined): Json[] {
  if (!Array.isArray(hours)) return []

  return hours
    .filter(
      (h) =>
        h?.day &&
        Object.hasOwn(DAY_NAMES, h.day) &&
        (h.closed || (isValidTime(h.opens) && isValidTime(h.closes))),
    )
    .map((h) =>
      compact({
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: `https://schema.org/${DAY_NAMES[h.day as string]}`,
        opens: h.closed ? '00:00' : h.opens?.trim(),
        closes: h.closed ? '00:00' : h.closes?.trim(),
      }),
    )
    .filter((h) => h.opens && h.closes)
}

export interface ListingForSchema {
  directoryAreaOnly?: boolean
  seo?: { title?: string | null; description?: string | null } | null
  relatedSlugs?: string[]
  name?: string | null
  slug?: string | null
  tagline?: string | null
  description?: unknown
  category?: string | null
  subcategories?: readonly string[] | null
  publicAmenities?: string[]
  acceptsRequests?: boolean
  /** The website's region and town (core website-location). */
  region?: string | null
  town?: string | null
  townAr?: string | null
  address?: string | null
  location?: unknown
  heroImage?: MediaField
  openingHours?: OpeningHour[] | null
}

/**
 * # Why there is still no rating in this markup
 *
 * There used to be a `googleRating` on every listing, copied in by staff, and
 * emitting it was the thing this comment existed to refuse: Google's structured
 * data policy requires an `aggregateRating` to summarise ratings the publisher
 * itself gathered and shows on the page, and republishing another site's
 * aggregate as your own costs the whole domain its rich results.
 *
 * That field is gone. The reviews the site now shows are its own - written by
 * guests who booked, held until a staff member publishes them - which is exactly
 * the kind of rating an `aggregateRating` is for.
 *
 * It is still not emitted, for a duller reason: the schema is built from the
 * listing alone, and the average lives in the reviews table. Adding it means
 * passing that average in from the page, which already computes it. Worth doing
 * once enough listings carry reviews for the markup to say something - a rating
 * asserted over one review is technically true and useless.
 */
export function listingSchema(listing: ListingForSchema, locale: Locale): Json {
  const path = listing.slug ? `/directory/${listing.slug}` : undefined
  const url = path ? absolute(path, locale) : undefined

  // Payload stores a point as [longitude, latitude] - GeoJSON order, the
  // reverse of how everyone says it aloud. Getting this backwards puts a Beirut
  // hotel in the Indian Ocean, which is why the collection validates it too.
  const point = Array.isArray(listing.location) ? (listing.location as number[]) : null
  const [lng, lat] = point ?? []

  const street = listing.address?.trim() || undefined
  const locality = townLabel(listing, locale) || undefined
  const region = websiteRegionLabel(listing.region, locale) || undefined

  const address = compact({
    '@type': 'PostalAddress',
    streetAddress: street,
    addressLocality: locality,
    addressRegion: region,
    addressCountry: 'LB',
  })

  // `@type` and the hardcoded country are always present, so counting keys does
  // not tell you whether the block says anything. Only emit it when at least one
  // real component of an address survived - "somewhere in Lebanon" is not an
  // address, and asserting it in markup is worse than staying quiet.
  const hasAddress = Boolean(street || locality || region)

  const kind = listingKind(listing)
  const type =
    listing.slug === 'beirut-kelna-sawa' || hasUnverifiedKind(listing)
      ? 'Thing'
      : (kind?.type ?? SCHEMA_TYPE[listing.category ?? ''] ?? 'LocalBusiness')
  const search = listingSearch(listing, locale)
  const seo = localizedListingSeo(listing.seo, locale)
  const description = seo?.description || search.description
  const related = listing.relatedSlugs
    ?.filter((slug) => slug && slug !== listing.slug)
    .map((slug) => absolute('/directory/' + slug, locale))
  // Directory sections do not verify an exact business address or a booking policy.
  if (listing.directoryAreaOnly) {
    return compact({
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': url ? url + '#webpage' : undefined,
      url,
      inLanguage: locale,
      name: seo?.title || listing.name,
      description,
      image: imageUrl(listing.heroImage),
      isPartOf: website,
      publisher,
      relatedLink: related,
    })
  }
  // A festival without dates or a specific venue is not a physical business.
  const place = type !== 'Thing'
  return compact({
    '@context': 'https://schema.org',
    '@type': type,
    name: listing.name,
    description,
    acceptsReservations: type === 'Restaurant' && listing.acceptsRequests ? true : undefined,
    amenityFeature: place
      ? listing.publicAmenities?.map((name) => ({
          '@type': 'LocationFeatureSpecification',
          name,
          value: true,
        }))
      : undefined,
    url,
    '@id': path ? `${absolute(path, 'en')}#place` : undefined,
    mainEntityOfPage: url
      ? compact({
          '@type': 'WebPage',
          '@id': url + '#webpage',
          url,
          name: listing.name,
          inLanguage: locale,
          description,
          isPartOf: website,
          publisher,
          relatedLink: related,
        })
      : undefined,
    image: imageUrl(listing.heroImage),
    address: place && hasAddress ? address : undefined,
    geo:
      place &&
      typeof lat === 'number' &&
      Math.abs(lat) <= 90 &&
      typeof lng === 'number' &&
      Math.abs(lng) <= 180
        ? { '@type': 'GeoCoordinates', latitude: lat, longitude: lng }
        : undefined,
    openingHoursSpecification: place ? openingHours(listing.openingHours) : undefined,
  })
}

export interface ArticleForSchema {
  title?: string | null
  slug?: string | null
  excerpt?: string | null
  body?: unknown
  publishedAt?: string | null
  updatedAt?: string | null
  heroImage?: MediaField
  author?: { name?: string | null } | null
}

export function articleSchema(article: ArticleForSchema, locale: Locale): Json {
  const url = article.slug ? absolute(`/magazine/articles/${article.slug}`, locale) : undefined

  return compact({
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    description: articleSummary(article, locale),
    url,
    '@id': url ? `${url}#article` : undefined,
    mainEntityOfPage: url,
    inLanguage: locale,
    isPartOf: website,
    image: imageUrl(article.heroImage),
    datePublished: article.publishedAt,
    dateModified: article.updatedAt ?? article.publishedAt,
    author: article.author?.name ? { '@type': 'Person', name: article.author.name } : publisher,
    publisher,
  })
}

/**
 * Identifies the publisher itself, so search engines can associate every page
 * with one entity rather than treating the site as unattributed pages.
 */
export function organizationSchema(): Json {
  return {
    '@context': 'https://schema.org',
    ...publisher,
    logo: `${SITE}/brand/icon-512.png`,
    // Public profiles listed on Vardenia's Linktree, without tracking parameters.
    sameAs: [
      LINKTREE_URL,
      'https://www.instagram.com/vardenia.lb',
      'https://www.facebook.com/profile.php?id=61596311108773',
      'https://www.tiktok.com/@vardenia.lb',
      'https://youtube.com/@Vardeniaa',
    ],
    description:
      'Vardenia publishes a travel magazine and an online directory of places to stay, eat and visit in Lebanon.',
    areaServed: { '@type': 'Country', name: 'Lebanon' },
  }
}

/** Publication identity stays independent of the availability of a digital file. */
export function issueSchema(issue: {
  name: string
  slug: string
  issueNumber: number
  locale: Locale
  description?: string
  publishedAt?: string | null
  cover?: MediaField
}): Json {
  const path = `/magazine/issues/${issue.slug}`
  const url = absolute(path, issue.locale)
  return compact({
    '@context': 'https://schema.org',
    '@type': 'PublicationIssue',
    '@id': `${absolute(path, 'en')}#issue`,
    name: issue.name,
    issueNumber: issue.issueNumber,
    description: issue.description,
    datePublished: issue.publishedAt,
    image: imageUrl(issue.cover),
    url,
    mainEntityOfPage: { '@type': 'WebPage', url, inLanguage: issue.locale, isPartOf: website },
    isPartOf: magazine,
    publisher,
  })
}

export function directoryListSchema(
  listings: Array<{
    slug?: string | null
    name?: string | null
    seo?: { noIndex?: boolean | null } | null
    brandCard?: { slug: string; name: string } | null
  }>,
  path: string,
  locale: Locale,
) {
  const entries = listings.filter((doc) => doc.slug && !doc.seo?.noIndex && !isPreviewBusiness(doc))
  if (!entries.length) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    mainEntityOfPage: { '@id': absolute(path, locale) + '#webpage' },
    itemListElement: entries.map((doc, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: doc.brandCard?.name ?? doc.name,
      url: absolute(
        doc.brandCard ? '/brands/' + doc.brandCard.slug : '/directory/' + doc.slug,
        locale,
      ),
    })),
  }
}
