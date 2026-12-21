import { dirFor, isLocale } from '@vardenia/i18n'
import { translatedCopy, translatedExample, translatedCredit } from './directory-translations'
import content from './directory-copy.json'
import corrections from './directory-categories.json'
import review from './directory-review.json'
import { directoryDemos } from './review-listing'
import type { Where } from 'payload'

// Cached card lists contain rendered text. Bump this key when the bundled
// copy changes, since those edits do not trigger a CMS publish event.
export const DIRECTORY_COPY_VERSION = 'directory-v8'

type Copy = {
  title: string
  description: string
  meta: string
  tagline: string
  links: [string, string][]
  suggestion?: string
  note?: string
}
type Entry = {
  name: string
  held: boolean
  search?: { names: string[]; area?: [string, string] }
  phone: string
  photoId?: number
  credit?: unknown
  also: [string, string][]
  en: Copy
  ar: Copy
}

export function directoryCopy(slug: string, locale?: string) {
  if (!Object.hasOwn(content, slug)) return
  const entry = content[slug as keyof typeof content] as Entry
  const text =
    locale === 'ar' ? entry.ar : (translatedCopy(slug, locale, entry.en.links) ?? entry.en)
  return { ...entry, text }
}

const hours = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day, i) =>
  i ? { day, closed: false, opens: '11:00', closes: '19:00' } : { day, closed: true },
)
function paragraph(text: string, direction: string) {
  return {
    type: 'paragraph',
    version: 1,
    format: '',
    indent: 0,
    direction,
    textFormat: 0,
    textStyle: '',
    children: [{ type: 'text', text, detail: 0, mode: 'normal', format: 0, style: '', version: 1 }],
  }
}

const unchanged = new Set([
  'slug',
  'id',
  'heroImage',
  'gallery',
  'tier',
  'brand',
  'createdAt',
  'updatedAt',
  '_status',
  'deletedAt',
  'qrCode',
  'listingNumber',
  'issue',
  'pageLayout',
  'isSample',
])

// Only project public frontend reads. Never apply this to CMS writes, partner
// dashboards, QR resolution or the internal reservation service. Preserve the
// query's field selection and current media, even when the owner changes a photo.
export function publicFields<T extends object>(record: T, locale: string): T {
  const doc = record as Record<string, unknown>
  const slug = doc.slug
  if (typeof slug !== 'string') return record
  const row = directoryCopy(slug, locale)
  const direction = isLocale(locale) ? dirFor(locale) : 'ltr'
  if (!row) {
    // Printed examples are excluded from discovery but must still work by QR.
    // Only replace the original demo text, never later edits in the CMS.
    const example = translatedExample(slug, locale, doc.description)
    if (!example) return record
    const children = example.map((line) => paragraph(line, direction))
    return {
      ...record,
      description: {
        root: { type: 'root', direction, version: 1, indent: 0, format: '', children },
      },
    }
  }
  const fix = Object.hasOwn(corrections, slug)
    ? corrections[slug as keyof typeof corrections]
    : undefined
  const allowed: Record<string, unknown> = {
    name: row.name,
    tagline: row.text.tagline,
    seo: {
      title: row.text.title,
      description: row.text.meta,
      noIndex: row.held || Boolean((doc.seo as { noIndex?: boolean })?.noIndex),
    },
    openingHours: slug === 'teleferique' ? hours : [],
    contact: row.phone ? { phone: row.phone } : null,
    booking: { enabled: false },
    verified: false,
    amenities: [],
    facilities: [],
    seasonality: [],
    seatingAreas: [],
    guestPrices: [],
    popularFacilities: [],
    propertyHighlights: [],
    stayPackages: [],
    staySeasons: [],
    category: row.held ? null : (fix?.[0] ?? doc.category),
    subcategories: row.held ? [] : fix ? [fix[1]] : doc.subcategories,
    city: row.held ? null : doc.city,
    governorate: row.held ? null : doc.governorate,
    region: row.held ? null : doc.region,
    town: row.held ? null : doc.town,
    townAr: row.held ? null : doc.townAr,
    townSlug: row.held ? null : doc.townSlug,
  }
  if ('description' in doc) {
    const children: unknown[] = row.text.description.split('\n').map((x) => paragraph(x, direction))
    const media = doc.heroImage as { id?: number } | number | null
    if (row.credit && (typeof media === 'number' ? media : media?.id) === row.photoId)
      children.push(translatedCredit(slug, locale, row.credit))
    allowed.description = {
      root: { type: 'root', direction, version: 1, indent: 0, format: '', children },
    }
  }
  return Object.fromEntries(
    Object.keys(doc).map((key) => [key, unchanged.has(key) ? doc[key] : (allowed[key] ?? null)]),
  ) as T
}

// Apply corrections before pagination. Other businesses retain ordinary CMS
// filters, including bookings and amenities where those fields are public.
export function directoryWhere(
  where: Where,
  category?: string,
  subcategory?: string,
  operational = false,
): Where {
  const hidden = operational
    ? [...directoryDemos, ...Object.keys(content)]
    : category || subcategory || where.townSlug || where.region
      ? [...directoryDemos, ...review]
      : directoryDemos
  if (!category && !subcategory) return { ...where, slug: { not_in: hidden } }
  const kind: Where = { slug: { not_in: Object.keys(corrections) } }
  if (category) kind.category = { equals: category }
  if (subcategory) kind.subcategories = { in: [subcategory] }
  const include = Object.entries(corrections)
    .filter(
      ([, [section, kind]]) =>
        (!category || category === section) && (!subcategory || subcategory === kind),
    )
    .map(([slug]) => slug)
  return {
    ...where,
    slug: { not_in: hidden },
    or: include.length ? [kind, { slug: { in: include } }] : [kind],
  }
}

export const countExclusions = [...directoryDemos, ...review]
export const categoryOverrides = JSON.stringify(corrections)
