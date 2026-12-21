import { categoryOfKind, TAXONOMY } from '@vardenia/core/taxonomy'
import { WEBSITE_REGIONS } from '@vardenia/core/website-location'
import type { Locale } from '@vardenia/i18n'
import { categoryLabel } from './labels'
import { SHOW_LOCATION } from './location-display'
import { listingSummary, richTextToPlain, summarise } from './plain-text'

interface SearchListing {
  slug?: string | null
  name?: string | null
  category?: string | null
  subcategories?: readonly string[] | null
  /** The website's region and town (core website-location). */
  region?: string | null
  town?: string | null
  townAr?: string | null
  townSlug?: string | null
  tagline?: string | null
  description?: unknown
  seo?: { title?: string | null; description?: string | null } | null
}

// Only narrow a category when the listing has one unambiguous, matching kind.
// A nightlife listing need not be a nightclub, nor a getaway a hotel.
const kinds: Record<string, { en: string; ar: string; type: string; collective?: boolean }> = {
  hotels: { en: 'Hotel', ar: 'فندق', type: 'Hotel' },
  getaways: { en: 'Getaway', ar: 'استراحة', type: 'LodgingBusiness' },
  restaurants: { en: 'Restaurant', ar: 'مطعم', type: 'Restaurant' },
  cafes: { en: 'Café', ar: 'مقهى', type: 'CafeOrCoffeeShop' },
  pools: { en: 'Swimming pool', ar: 'مسبح', type: 'LocalBusiness' },
  nightlife: { en: 'Nightlife', ar: 'الحياة الليلية', type: 'LocalBusiness', collective: true },
  'historic-sites': { en: 'Historic site', ar: 'موقع تاريخي', type: 'TouristAttraction' },
  festivals: { en: 'Festival', ar: 'مهرجان', type: 'Thing' },
  activities: { en: 'Activity', ar: 'نشاط', type: 'TouristAttraction' },
  malls: { en: 'Shopping centre', ar: 'مركز تسوّق', type: 'ShoppingCenter' },
  gyms: { en: 'Gym', ar: 'نادٍ رياضي', type: 'ExerciseGym' },
  'car-rental': { en: 'Car rental', ar: 'تأجير سيارات', type: 'AutoRental', collective: true },
}

// Exclude unreliable import labels from generated claims. Nothing is substituted:
// the next admin category change automatically ends the exclusion.
const unverifiedKinds = new Map([
  ['a-petit-pas', 'pools'],
  ['beirut-afloat', 'pools'],
  ['blue-interval', 'pools'],
  ['en-forme', 'pools'],
  ['forme-libre', 'pools'],
  ['le-declic', 'pools'],
  ['le-tempo', 'pools'],
  ['matbakh-loulou', 'getaways'],
  ['mawjet-beirut', 'pools'],
  ['mouvement', 'pools'],
  ['move-sans-pose', 'pools'],
  ['move-ya-7ay', 'pools'],
  ['qasaatna', 'activities'],
  ['sabhet-hala', 'getaways'],
  ['seaways', 'hotels'],
])

export function hasUnverifiedKind(listing: SearchListing) {
  const label = listing.slug && unverifiedKinds.get(listing.slug)
  return !!label && !!listing.subcategories?.includes(label)
}

export function listingKind(listing: SearchListing) {
  if (hasUnverifiedKind(listing)) return
  const kind = listing.subcategories?.length === 1 ? listing.subcategories[0] : undefined
  return kind && listing.category && categoryOfKind(kind) === listing.category
    ? kinds[kind]
    : undefined
}

function usableCopy(text: string, locale: 'en' | 'ar', name: string) {
  const prose = text.replace(name, '').trim()
  if (!prose || /^President (?:&|and) CEO\s*:/i.test(text)) return false
  if (locale === 'ar') return /[\u0621-\u064a]{2,}/u.test(prose)
  // Imported Lebanese in Latin script uses numerals as consonants. Strip
  // the brand first and leave ordinary measurements and dates alone.
  return (
    /[a-z]/i.test(prose) &&
    !/(?:[a-z][2356789][a-z]|\b[2356789](?!km\b|am\b|pm\b|kg\b|m\b|h\b|nd\b|rd\b|th\b)[a-z]+\b)/i.test(
      prose,
    )
  )
}

// The town is a browsing area: a link to the directory filtered to its region
// and town, on the website's own regions and Google's towns (18 December 2026).
export function listingArea(listing: SearchListing, locale: 'en' | 'ar') {
  if (!SHOW_LOCATION) return
  const region = WEBSITE_REGIONS.find((g) => g.slug === listing.region)
  if (!region) return
  const query = new URLSearchParams({ where: region.slug })
  const town = listing.townSlug && listing.town ? listing.town : null
  if (town && listing.townSlug !== region.slug) query.set('city', listing.townSlug!)
  const name = town ? (locale === 'ar' && listing.townAr ? listing.townAr : town) : region[locale]
  return {
    name,
    label: locale === 'en' && ['North', 'South'].includes(name) ? name + ' Lebanon' : name,
    query,
  }
}

// Payload can fall back to English for each empty localized SEO field separately.
// Retain authored Arabic overrides and preserve the image and visibility flags.
export function localizedListingSeo<T extends NonNullable<SearchListing['seo']>>(
  seo: T | null | undefined,
  locale: Locale,
) {
  if (locale !== 'ar' || !seo) return seo
  const arabic = (v?: string | null) => (v && /[ء-ي]/u.test(v) ? v : undefined)
  return { ...seo, title: arabic(seo.title), description: arabic(seo.description) }
}

function areaPhrase(area: string | undefined, ar: boolean) {
  if (!area) return ar ? 'لبنان' : 'Lebanon'
  if (ar) return area === 'بيروت' ? 'بيروت، لبنان' : `منطقة ${area}، لبنان`
  if (area === 'Beirut') return 'Beirut, Lebanon'
  if (area === 'North') return 'northern Lebanon'
  if (area === 'South') return 'southern Lebanon'
  return `the ${area} area of Lebanon`
}

export function listingSearch(listing: SearchListing, locale: Locale) {
  const name = listing.name?.trim() || ''
  if (!name || (locale !== 'en' && locale !== 'ar')) {
    return {
      title: name,
      description: listingSummary(listing),
      answer: undefined,
    }
  }
  const ar = locale === 'ar'
  const kind = listingKind(listing)
  const category =
    !hasUnverifiedKind(listing) && TAXONOMY.find((item) => item.slug === listing.category)
  const label = kind?.[locale] ?? (category ? categoryLabel(category.slug, locale) : '')
  const area = listingArea(listing, locale)?.name
  const country = ar ? 'لبنان' : 'Lebanon'
  const repeat = name.toLowerCase().endsWith(' ' + label.toLowerCase())
  const location =
    area === 'North' ? 'North Lebanon' : area === 'South' ? 'South Lebanon' : area || country
  const detail = !label || repeat ? location : [label, location].join(ar ? ' في ' : ' in ')
  const title = [name, detail].join(' | ')

  // These are directory areas, not confirmed street addresses. In particular
  // a business in the Batroun section can be outside the town itself.
  const where = areaPhrase(area, ar)
  let fact = ar
    ? `يضمّ دليل فاردينيا ${name} ضمن ${label || 'الأماكن'} في ${where}.`
    : `Vardenia lists ${name} under ${label || 'Places'} in ${where}.`
  if (!label) {
    fact = ar ? `يضمّ دليل فاردينيا ${name} في ${where}.` : `Vardenia lists ${name} in ${where}.`
  } else if (repeat && kind && !ar) {
    fact = `${name} is in ${where}.`
  } else if (kind && !kind.collective) {
    const article = /^[aeiou]/i.test(kind.en) ? 'an' : 'a'
    fact = ar
      ? `${name} ${kind.ar} في ${where}.`
      : `${name} is ${article} ${kind.en.toLowerCase()} in ${where}.`
  }
  const tagline = listing.tagline?.trim()
  // This imported tagline names another business. Only skip the affected text.
  const unrelated = listing.slug === 'sobh-w-leil' && tagline?.includes('Sama El Deir')
  if (tagline && !unrelated && usableCopy(tagline, locale, name)) {
    return { title, description: summarise(tagline), answer: undefined }
  }
  const copy = richTextToPlain(listing.description)
  if (usableCopy(copy, locale, name)) {
    return { title, description: summarise(copy), answer: undefined }
  }
  return { title, description: summarise(fact), answer: fact }
}
