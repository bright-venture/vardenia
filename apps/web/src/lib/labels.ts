/**
 * Slug to human label, in the reader's language.
 *
 * All of these read from the shared taxonomy, so a category renamed in
 * packages/core changes here, in the admin dropdowns and in the app at once.
 * Unknown slugs return the slug itself rather than an empty string, which makes
 * a data problem visible on the page instead of silently blank.
 */

import {
  ACTIVITY_GROUPS,
  ACTIVITY_LEVELS,
  ACTIVITY_TYPES,
  AMENITIES,
} from '@vardenia/core/attributes'
import { GOVERNORATES } from '@vardenia/core/regions'
import { websiteRegionName, websiteTownName } from '@vardenia/core/website-location'
import areas from './directory-translations/areas.json'
import { type SiteSection } from '@vardenia/core/sections'
import { TAXONOMY } from '@vardenia/core/taxonomy'
import { sectionDescription, sectionLabel, taxonomyLabel, type Locale } from '@vardenia/i18n'

/**
 * The core region records supply English and Arabic. Listing addresses also
 * have local display names, without changing stored names or location keys.
 * Categories, subcategories and amenities go through
 * `localize`, which additionally consults the taxonomy translations in
 * @vardenia/i18n for the other eight UI languages, falling back to core's
 * English when there is no override.
 */
const pick = (entry: { en: string; ar: string }, locale: Locale) =>
  locale === 'ar' ? entry.ar : entry.en

const localize = (entry: { slug: string; en: string; ar: string }, locale: Locale) =>
  locale === 'ar'
    ? entry.ar
    : locale === 'en'
      ? entry.en
      : (taxonomyLabel(entry.slug, locale) ?? entry.en)

export function categoryLabel(slug: string | null | undefined, locale: Locale): string {
  if (!slug) return ''
  const found = TAXONOMY.find((c) => c.slug === slug)
  return found ? localize(found, locale) : slug
}

export function subcategoryLabel(slug: string | null | undefined, locale: Locale): string {
  if (!slug) return ''
  for (const category of TAXONOMY) {
    const child = category.children.find((c) => c.slug === slug)
    if (child) return localize(child, locale)
  }
  return slug
}

export function governorateLabel(slug: string | null | undefined, locale: Locale): string {
  if (!slug) return ''
  const found = GOVERNORATES.find((g) => g.slug === slug)
  return found ? pick(found, locale) : slug
}

export function cityLabel(slug: string | null | undefined, locale: Locale): string {
  if (!slug) return ''
  for (const governorate of GOVERNORATES) {
    const city = governorate.cities.find((d) => d.slug === slug)
    if (city) return pick(city, locale)
  }
  return slug
}

// Translate the displayed location on listing pages and cards. Keep the
// canonical CMS names used for partner imports and branch matching.
function listingAreaLabel(slug: string | null | undefined, locale: Locale) {
  if (!slug || locale === 'en' || locale === 'ar' || !Object.hasOwn(areas, slug)) return
  return areas[slug as keyof typeof areas][locale]
}

export function placeLabel(
  governorate: string | null | undefined,
  city: string | null | undefined,
  locale: Locale,
): string {
  const g = listingAreaLabel(governorate, locale) ?? governorateLabel(governorate, locale)
  const d = listingAreaLabel(city, locale) ?? cityLabel(city, locale)
  const separator = locale === 'ur' ? '، ' : locale === 'zh' ? '，' : ', '
  return d && g && d !== g ? [d, g].join(separator) : d || g
}

/**
 * The website's region name (one of the nine governorates, core
 * website-location), in English or Arabic like the magazine's regions. An old
 * magazine region slug still names itself, so nothing reads blank.
 */
export function websiteRegionLabel(slug: string | null | undefined, locale: Locale): string {
  if (!slug) return ''
  return websiteRegionName(slug, locale) || governorateLabel(slug, locale)
}

/** A listing's town on the website, in Arabic when there is one, else Google's English. */
export function townLabel(
  listing: { town?: string | null; townAr?: string | null },
  locale: Locale,
): string {
  return websiteTownName(listing, locale)
}

/** "Jounieh, Keserwan-Jbeil", or the region alone: where a listing is on the website. */
export function websitePlaceLabel(
  listing: { region?: string | null; town?: string | null; townAr?: string | null },
  locale: Locale,
): string {
  const r = websiteRegionLabel(listing.region, locale)
  const town = townLabel(listing, locale)
  if (town && r && town !== r) return `${town}, ${r}`
  return town || r
}

export function amenityLabel(slug: string, locale: Locale): string {
  const found = AMENITIES.find((a) => a.slug === slug)
  return found ? localize(found, locale) : slug
}

/** A kind of activity (skydiving, scuba diving...), 16 December 2026. */
export function activityTypeLabel(slug: string, locale: Locale): string {
  const found = ACTIVITY_TYPES.find((a) => a.slug === slug)
  return found ? localize(found, locale) : slug
}

/** The heading a kind of activity is grouped under (In the air, On land...). */
export function activityGroupLabel(slug: string, locale: Locale): string {
  const found = ACTIVITY_GROUPS.find((a) => a.slug === slug)
  return found ? pick(found, locale) : slug
}

/** Beginners welcome, or Experience needed. */
export function activityLevelLabel(slug: string, locale: Locale): string {
  const found = ACTIVITY_LEVELS.find((a) => a.slug === slug)
  return found ? pick(found, locale) : slug
}

/** What sectionName and sectionSummary read; Event Staff has no category. */
type SectionWords = Pick<SiteSection, 'path' | 'en' | 'ar' | 'descriptionEn' | 'descriptionAr'>

/**
 * A section's name and one-line summary, in the reader's language.
 *
 * English and Arabic are the section's own fields (they seed the taxonomy and
 * print); the other eight UI languages come from the section translations in
 * @vardenia/i18n, falling back to the English field.
 */
export function sectionName(section: SectionWords, locale: Locale): string {
  return locale === 'ar'
    ? section.ar
    : locale === 'en'
      ? section.en
      : (sectionLabel(section.path, locale) ?? section.en)
}

export function sectionSummary(section: SectionWords, locale: Locale): string {
  return locale === 'ar'
    ? section.descriptionAr
    : locale === 'en'
      ? section.descriptionEn
      : (sectionDescription(section.path, locale) ?? section.descriptionEn)
}
