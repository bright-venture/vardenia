import type { CategorySlug } from './taxonomy'

/**
 * The six sections of the site, and the category each one is.
 *
 * # Why this exists
 *
 * The navigation and the database used to speak different languages. The sitemap
 * had Stay, Eat & Drink, Experiences and Plan; the database has seven category
 * slugs stamped onto every listing and into every printed QR code. Three
 * categories - weddings, lifestyle and healthcare - existed in the data, could
 * be sold to, and had nowhere in the navigation to live. A wedding venue could
 * have been given a printed code pointing at a section that did not exist, and
 * print cannot be recalled.
 *
 * So there is now exactly one section per category, and this file is the only
 * place the two vocabularies meet.
 *
 * # Why a Record and not an array
 *
 * `Record<CategorySlug, ...>` is the whole point. TypeScript refuses to compile
 * if a category is missing a section, so adding an eighth category to the
 * taxonomy breaks the build here rather than quietly producing a category no
 * navigation reaches. That is the failure this file was written to make
 * impossible, and a hand-written array would not prevent it.
 *
 * # Paths are not slugs, deliberately
 *
 * `/stay` reads better than `/hospitality` and is what a premium travel brand
 * would print. The slug stays `hospitality` because it is in the database and on
 * paper. The mapping is small, exhaustive and tested, so the readable URL costs
 * nothing in drift.
 *
 * # The Arabic labels
 *
 * Taken from the taxonomy rather than translated fresh, so they match what the
 * admin panel and the filters already say. "Stay" against الضيافة is a slightly
 * looser pairing than the English, and is worth a look from an Arabic speaker
 * before launch - but a reviewed label that is a little formal beats an invented
 * one that might be wrong.
 */

export interface SiteSection {
  /** URL segment, e.g. `stay` for /stay. Never the category slug. */
  path: string
  /** The category this section is. One per section, no overlap. */
  category: CategorySlug
  en: string
  ar: string
  /**
   * One line, for the menu that lists all six at once.
   *
   * Six names in a row tell a first-time visitor almost nothing - "Lifestyle"
   * and "Experiences" could be anything. These say what is actually behind each
   * one, in the words a reader would use rather than the taxonomy's.
   */
  descriptionEn: string
  descriptionAr: string
}

const BY_CATEGORY: Record<CategorySlug, Omit<SiteSection, 'category'>> = {
  hospitality: {
    path: 'stay',
    en: 'Stay',
    ar: 'الضيافة',
    descriptionEn: 'Hotels and getaways',
    descriptionAr: 'فنادق واستراحات',
  },
  'food-and-beverage': {
    path: 'eat-and-drink',
    en: 'Eat & Drink',
    ar: 'المأكولات والمشروبات',
    descriptionEn: 'Restaurants, cafes, pools and nightlife',
    descriptionAr: 'مطاعم ومقاهي ومسابح وحياة ليلية',
  },
  tourism: {
    path: 'experiences',
    en: 'Experiences',
    ar: 'السياحة',
    descriptionEn: 'Historic sites, guided tours, festivals and activities',
    descriptionAr: 'مواقع تاريخية وجولات مع مرشد ومهرجانات وأنشطة',
  },
  weddings: {
    path: 'weddings',
    en: 'Weddings',
    ar: 'الأعراس',
    descriptionEn: 'Event planners for the day itself',
    descriptionAr: 'منظمو مناسبات ليومكم الكبير',
  },
  lifestyle: {
    path: 'lifestyle',
    en: 'Lifestyle',
    ar: 'نمط الحياة',
    descriptionEn: 'Malls and gyms',
    descriptionAr: 'مراكز تسوق ونوادي رياضية',
  },
  transportation: {
    path: 'getting-around',
    en: 'Getting Around',
    ar: 'النقل',
    descriptionEn: 'Car rental, airport transfers and private drivers',
    descriptionAr: 'تأجير سيارات ونقل من المطار وسائقون خاصون',
  },
  services: {
    path: 'services',
    en: 'Services',
    ar: 'خدمات',
    descriptionEn: 'Services for visitors and residents',
    descriptionAr: 'خدمات للزوار والمقيمين',
  },
  other: {
    path: 'other',
    en: 'Other',
    ar: 'أخرى',
    descriptionEn: 'Places that fit no other section',
    descriptionAr: 'أماكن لا تندرج في أي قسم آخر',
  },
}

/**
 * Navigation order, which is not the taxonomy's order.
 *
 * Stay, Eat & Drink and Experiences come first because they are what a visitor
 * arrives looking for and where the listings are today. Getting Around is
 * something you need once you are here rather than something you browse, so
 * it sits at the end.
 */
const ORDER: readonly CategorySlug[] = [
  'hospitality',
  'food-and-beverage',
  'tourism',
  'weddings',
  'lifestyle',
  'transportation',
  'services',
  'other',
]

export const SECTIONS: readonly SiteSection[] = ORDER.map((category) => ({
  category,
  ...BY_CATEGORY[category],
}))

/** The section for a category, for building a link from a listing. */
export function sectionForCategory(category: string | null | undefined): SiteSection | null {
  if (!category) return null
  return SECTIONS.find((section) => section.category === category) ?? null
}

/**
 * The section at a URL path, or null.
 *
 * Null is what makes `/stayy` a 404 rather than an empty listing page. The route
 * is a top-level dynamic segment, so it sees every unmatched one-segment path
 * and has to reject anything that is not one of the six.
 */
export function sectionForPath(path: string | null | undefined): SiteSection | null {
  if (!path) return null
  return SECTIONS.find((section) => section.path === path) ?? null
}

/** Every section path, for static generation. */
export const SECTION_PATHS: readonly string[] = SECTIONS.map((section) => section.path)

/**
 * The seventh section, Event Staff (18 November 2026).
 *
 * Not a category of listings: there is nothing to browse. A guest picks
 * Hostesses or Waiters and sends the Vardenia team a request through a form
 * (signed-in guests only), and the team answers it. Kept apart from SECTIONS,
 * which are tied one to one to listing categories and drive the directory,
 * the filters and the database enums; the navigation lists it after them.
 */
export interface StaffRole {
  slug: 'hostesses' | 'waiters'
  en: string
  ar: string
}

export const EVENT_STAFF_ROLES: readonly StaffRole[] = [
  { slug: 'hostesses', en: 'Hostesses', ar: 'مضيفات' },
  { slug: 'waiters', en: 'Waiters', ar: 'نادلون' },
]

export const EVENT_STAFF_SECTION = {
  path: 'event-staff',
  en: 'Event Staff',
  ar: 'طاقم المناسبات',
  descriptionEn: 'Hostesses and waiters for your event',
  descriptionAr: 'مضيفات ونادلون لمناسبتكم',
} as const

/**
 * Whether Event Staff is still coming soon. It was (25 November 2026, the
 * owner's decision), with a Coming soon notice instead of the two request
 * forms; opened on 10 December 2026 (docs/EVENT-STAFF-PRD.md). Set back to
 * true to close it again: the badge, the page, the forms and the sitemap all
 * follow this one switch.
 */
export const EVENT_STAFF_COMING_SOON = false

export function staffRoleForSlug(slug: string | null | undefined): StaffRole | null {
  return EVENT_STAFF_ROLES.find((role) => role.slug === slug) ?? null
}
