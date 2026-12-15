/**
 * The things a listing has, as opposed to the thing it is.
 *
 * Category and subcategory say what a place is; these say what it offers and
 * what it costs. They are filters on every list screen.
 *
 * # Why they moved here
 *
 * The amenity list was written out twice: once as `options` on the Businesses
 * collection and again as a label map in the web app. Two copies of sixteen
 * slugs, and nothing connecting them - rename one and the admin panel offers a
 * value the site renders as a raw slug. Adding a filter would have made three.
 *
 * One list, read by the collection, by the labels, and by the filters.
 */

export interface Labelled {
  slug: string
  en: string
  ar: string
}

/**
 * What a place offers.
 *
 * # The order is the database's, not a design choice
 *
 * Payload derives a Postgres enum from this array, and enum member order is part
 * of the type - so reordering it for readability generates a migration that
 * drops and recreates the type on four tables. That is safe at this size and
 * pure churn: the values are identical, only the declared order moves.
 *
 * So this stays in the order the enum already has. If the filter row wants a
 * different order - putting wheelchair access first, which it should - that is a
 * sort where it is rendered, not a change here.
 */
export const AMENITIES: readonly Labelled[] = [
  { slug: 'sea-view', en: 'Sea view', ar: 'إطلالة على البحر' },
  { slug: 'mountain-view', en: 'Mountain view', ar: 'إطلالة جبلية' },
  { slug: 'pool', en: 'Pool', ar: 'مسبح' },
  { slug: 'spa', en: 'Spa', ar: 'سبا' },
  { slug: 'valet-parking', en: 'Valet parking', ar: 'خدمة ركن السيارات' },
  { slug: 'free-parking', en: 'Free parking', ar: 'موقف مجاني' },
  { slug: 'accessible', en: 'Wheelchair accessible', ar: 'مهيأ لذوي الاحتياجات' },
  { slug: 'family-friendly', en: 'Family friendly', ar: 'مناسب للعائلات' },
  { slug: 'pet-friendly', en: 'Pet friendly', ar: 'يسمح بالحيوانات الأليفة' },
  { slug: 'outdoor-seating', en: 'Outdoor seating', ar: 'جلسات خارجية' },
  { slug: 'live-music', en: 'Live music', ar: 'موسيقى حية' },
  { slug: 'alcohol', en: 'Alcohol served', ar: 'يقدم الكحول' },
  { slug: 'halal', en: 'Halal options', ar: 'خيارات حلال' },
  { slug: 'vegetarian', en: 'Vegetarian options', ar: 'خيارات نباتية' },
  { slug: 'wifi', en: 'Wi-Fi', ar: 'واي فاي' },
  { slug: 'air-conditioning', en: 'Air conditioning', ar: 'تكييف' },
  // Kind-specific (15 December 2026), offered by amenitiesFor to the kinds
  // they fit and left out of the public filter (BASE_AMENITY_SLUGS). Appended,
  // never inserted: the order is the enum's.
  { slug: 'showers', en: 'Showers', ar: 'دوش' },
  { slug: 'lockers', en: 'Lockers', ar: 'خزائن' },
  { slug: 'changing-rooms', en: 'Changing rooms', ar: 'غرف لتبديل الملابس' },
  { slug: 'towels', en: 'Towels provided', ar: 'مناشف متوفرة' },
  { slug: 'women-only-hours', en: 'Women-only hours', ar: 'أوقات مخصصة للنساء' },
  { slug: 'group-classes', en: 'Group classes', ar: 'حصص جماعية' },
  { slug: 'personal-training', en: 'Personal training', ar: 'تدريب شخصي' },
  { slug: 'sunbeds', en: 'Sunbeds', ar: 'أسرّة تشمّس' },
  { slug: 'kids-pool', en: "Kids' pool", ar: 'مسبح للأطفال' },
  { slug: 'lifeguard', en: 'Lifeguard on duty', ar: 'منقذ' },
  { slug: 'kids-play-area', en: "Kids' play area", ar: 'منطقة ألعاب للأطفال' },
  { slug: 'food-court', en: 'Food court', ar: 'ساحة مطاعم' },
  { slug: 'cinema', en: 'Cinema', ar: 'سينما' },
  { slug: 'prayer-room', en: 'Prayer room', ar: 'مصلّى' },
  { slug: 'guided-visits', en: 'Guided visits', ar: 'زيارات مع مرشد' },
  { slug: 'audio-guide', en: 'Audio guide', ar: 'دليل صوتي' },
  { slug: 'gift-shop', en: 'Gift shop', ar: 'متجر هدايا' },
  { slug: 'equipment-provided', en: 'Equipment provided', ar: 'المعدات متوفرة' },
  { slug: 'hotel-pickup', en: 'Pickup from your hotel', ar: 'نقل من الفندق' },
  { slug: 'comes-to-you', en: 'Comes to you', ar: 'خدمة في موقعكم' },
]

/**
 * The first sixteen, which every kind could tick before 15 December 2026: the
 * public filter and any kind without its own list (restaurants, hotels) keep
 * to these, so the filter does not grow to thirty-six buttons.
 */
export const BASE_AMENITY_SLUGS: readonly string[] = AMENITIES.slice(0, 16).map((a) => a.slug)

/**
 * Price bands.
 *
 * Stored as the strings '1' to '4' because Payload select values are strings,
 * and changing that now would be a migration for no gain. `marks` is what a
 * reader sees; the admin panel wants the word as well as the symbol.
 */
export const PRICE_RANGES: readonly (Labelled & { marks: string })[] = [
  { slug: '1', marks: '$', en: 'Budget', ar: 'اقتصادي' },
  { slug: '2', marks: '$$', en: 'Moderate', ar: 'متوسط' },
  { slug: '3', marks: '$$$', en: 'Upscale', ar: 'راقٍ' },
  { slug: '4', marks: '$$$$', en: 'Luxury', ar: 'فاخر' },
]

export const AMENITY_SLUGS: readonly string[] = AMENITIES.map((a) => a.slug)

/**
 * Amenities no longer offered or shown (15 December 2026): nothing related to
 * religion. The value stays in the database type, so a listing that ticked
 * it still saves; the partner form shows it ticked so it can be unticked, and
 * the listing page never shows it.
 */
export const RETIRED_AMENITY_SLUGS: readonly string[] = ['prayer-room']

/**
 * The amenities worth offering each kind of place (15 December 2026): a cafe is
 * not asked about a spa, a gym not about halal options. Halal and vegetarian
 * options only where food is the main offer (restaurants and cafes), so not
 * pools or festivals. A listing filed under several kinds gets every kind's
 * list; a kind not named here (restaurants, hotels, other) gets the first
 * sixteen. Only narrows what the partner form offers: the admin
 * keeps the full list, and an amenity already ticked stays shown.
 */
const AMENITIES_BY_KIND: Readonly<Record<string, readonly string[]>> = {
  getaways: [
    'sea-view',
    'mountain-view',
    'pool',
    'spa',
    'free-parking',
    'accessible',
    'family-friendly',
    'pet-friendly',
    'outdoor-seating',
    'wifi',
    'air-conditioning',
    'kids-pool',
    'sunbeds',
  ],
  cafes: [
    'sea-view',
    'mountain-view',
    'valet-parking',
    'free-parking',
    'accessible',
    'family-friendly',
    'pet-friendly',
    'outdoor-seating',
    'live-music',
    'alcohol',
    'halal',
    'vegetarian',
    'wifi',
    'air-conditioning',
    'kids-play-area',
  ],
  pools: [
    'sea-view',
    'mountain-view',
    'spa',
    'valet-parking',
    'free-parking',
    'accessible',
    'family-friendly',
    'live-music',
    'alcohol',
    'wifi',
    'showers',
    'lockers',
    'changing-rooms',
    'towels',
    'sunbeds',
    'kids-pool',
    'lifeguard',
  ],
  nightlife: [
    'sea-view',
    'mountain-view',
    'pool',
    'valet-parking',
    'free-parking',
    'accessible',
    'outdoor-seating',
    'live-music',
    'alcohol',
    'air-conditioning',
  ],
  'historic-sites': [
    'sea-view',
    'mountain-view',
    'free-parking',
    'accessible',
    'family-friendly',
    'pet-friendly',
    'guided-visits',
    'audio-guide',
    'gift-shop',
  ],
  'guided-tours': [
    'accessible',
    'family-friendly',
    'pet-friendly',
    'air-conditioning',
    'hotel-pickup',
    'equipment-provided',
  ],
  festivals: [
    'sea-view',
    'mountain-view',
    'valet-parking',
    'free-parking',
    'accessible',
    'family-friendly',
    'pet-friendly',
    'live-music',
    'alcohol',
    'kids-play-area',
    'food-court',
  ],
  activities: [
    'sea-view',
    'mountain-view',
    'pool',
    'free-parking',
    'accessible',
    'family-friendly',
    'pet-friendly',
    'equipment-provided',
    'hotel-pickup',
    'showers',
    'lockers',
    'changing-rooms',
  ],
  malls: [
    'valet-parking',
    'free-parking',
    'accessible',
    'family-friendly',
    'pet-friendly',
    'wifi',
    'air-conditioning',
    'food-court',
    'cinema',
    'kids-play-area',
  ],
  gyms: [
    'pool',
    'spa',
    'valet-parking',
    'free-parking',
    'accessible',
    'wifi',
    'air-conditioning',
    'showers',
    'lockers',
    'changing-rooms',
    'towels',
    'women-only-hours',
    'group-classes',
    'personal-training',
  ],
  // Counters such as Whish and OMT (15 December 2026): nothing about coming to you.
  services: ['free-parking', 'accessible', 'wifi', 'air-conditioning'],
  'car-rental': [
    'accessible',
    'family-friendly',
    'pet-friendly',
    'wifi',
    'air-conditioning',
    'comes-to-you',
  ],
  'airport-transfers': [
    'accessible',
    'family-friendly',
    'pet-friendly',
    'wifi',
    'air-conditioning',
  ],
  'private-drivers': [
    'accessible',
    'family-friendly',
    'pet-friendly',
    'wifi',
    'air-conditioning',
    'hotel-pickup',
  ],
}

/**
 * The amenity slugs to offer a listing of these kinds, in the AMENITIES order.
 * A kind with no list here (restaurants, hotels, event planners, other) brings
 * the first sixteen (BASE_AMENITY_SLUGS).
 */
export function amenitiesFor(subcategories: readonly (string | null | undefined)[]): string[] {
  const kinds = subcategories.filter((slug): slug is string => Boolean(slug))
  const wanted = new Set(
    kinds.length === 0
      ? BASE_AMENITY_SLUGS
      : kinds.flatMap((slug) => AMENITIES_BY_KIND[slug] ?? BASE_AMENITY_SLUGS),
  )
  return AMENITY_SLUGS.filter((slug) => wanted.has(slug))
}

/**
 * What a visitor pays (15 December 2026), in US dollars like every guest price
 * on the site. A price says what it is for, so a pool's entry and a gym's
 * month pass read as what they are rather than as a $ to $$$$ band.
 */
export const GUEST_PRICE_KINDS: readonly Labelled[] = [
  { slug: 'entry', en: 'Entry', ar: 'الدخول' },
  { slug: 'per-person', en: 'Per person', ar: 'للشخص' },
  { slug: 'child', en: 'Child', ar: 'الطفل' },
  { slug: 'ticket', en: 'Tickets from', ar: 'التذاكر ابتداءً من' },
  { slug: 'day-pass', en: 'Day pass', ar: 'بطاقة يوم' },
  { slug: 'week-pass', en: 'Week pass', ar: 'بطاقة أسبوع' },
  { slug: 'month-pass', en: 'Month pass', ar: 'اشتراك شهري' },
  { slug: 'minimum-charge', en: 'Minimum charge', ar: 'الحد الأدنى للطلب' },
]

const GUEST_PRICES_BY_KIND: Readonly<Record<string, readonly string[]>> = {
  pools: ['entry', 'child'],
  nightlife: ['entry', 'minimum-charge'],
  'historic-sites': ['entry', 'child'],
  'guided-tours': ['per-person', 'child'],
  festivals: ['ticket'],
  activities: ['per-person', 'child'],
  gyms: ['day-pass', 'week-pass', 'month-pass'],
}

/** The guest price kinds a listing of these kinds can state, in GUEST_PRICE_KINDS order; none for most. */
export function guestPricesFor(subcategories: readonly (string | null | undefined)[]): string[] {
  const wanted = new Set(
    subcategories.flatMap((slug) => (slug && GUEST_PRICES_BY_KIND[slug]) || []),
  )
  return GUEST_PRICE_KINDS.map((k) => k.slug).filter((slug) => wanted.has(slug))
}

/** Places whose entry can be free (a historic site, a festival), said in so many words. */
export function canBeFreeEntry(subcategories: readonly (string | null | undefined)[]): boolean {
  return subcategories.some((slug) => slug === 'historic-sites' || slug === 'festivals')
}

export const GUEST_PRICE_SLUGS: readonly string[] = GUEST_PRICE_KINDS.map((k) => k.slug)

/** Payload `options` for the guest price kind. */
export const guestPriceOptions = GUEST_PRICE_KINDS.map((k) => ({ label: k.en, value: k.slug }))

export const PRICE_SLUGS: readonly string[] = PRICE_RANGES.map((p) => p.slug)

/** Payload `options`, so the collection and the filters cannot describe different things. */
export const amenityOptions = AMENITIES.map((a) => ({ label: a.en, value: a.slug }))

export const priceRangeOptions = PRICE_RANGES.map((p) => ({
  label: `${p.marks} - ${p.en}`,
  value: p.slug,
}))

/**
 * Visit details (15 December 2026): what a reader needs before going, beyond
 * hours and prices, by kind of place.
 *
 * - festivals: the dates of each edition (in place of weekly hours), the
 *   line-up and a ticket link;
 * - guided tours: meeting point, departure days and times, duration,
 *   languages, largest group and what is included;
 * - activities: duration, minimum age, meeting point and season;
 * - pools and historic sites: the season (open June to September);
 * - nightlife: event nights, weekly or on a date;
 * - services (counters such as Whish and OMT): what they do, in a few words.
 *
 * A festival edition may carry its own line-up and ticket price; the
 * listing's line-up and Tickets from price stand for editions without one.
 */
export type VisitField =
  | 'festivalDates'
  | 'lineup'
  | 'ticketUrl'
  | 'meetingPoint'
  | 'departures'
  | 'durationHours'
  | 'languages'
  | 'maxGroupSize'
  | 'included'
  | 'minAge'
  | 'season'
  | 'eventNights'
  | 'serviceType'
  | 'areaServed'

const VISIT_FIELDS_BY_KIND: Readonly<Record<string, readonly VisitField[]>> = {
  festivals: ['festivalDates', 'lineup', 'ticketUrl'],
  'guided-tours': [
    'meetingPoint',
    'departures',
    'durationHours',
    'languages',
    'maxGroupSize',
    'included',
  ],
  activities: ['durationHours', 'minAge', 'meetingPoint', 'season'],
  pools: ['season'],
  'historic-sites': ['season'],
  nightlife: ['eventNights'],
  // Counters such as Whish and OMT: what they do, in a few words. Regions
  // served and languages left them on 15 December 2026.
  services: ['serviceType'],
}

/** At most this many event nights on a listing. */
export const MAX_EVENT_NIGHTS = 20

/** The visit details a listing of these kinds can state. */
export function visitFieldsFor(
  subcategories: readonly (string | null | undefined)[],
): VisitField[] {
  const out = new Set<VisitField>()
  for (const slug of subcategories)
    for (const f of (slug && VISIT_FIELDS_BY_KIND[slug]) || []) out.add(f)
  return [...out]
}

/**
 * A listing that is only a festival: it runs on dates, not weekly hours, so
 * the partner sets dates instead of hours and the page shows no Open now.
 */
export function runsOnDates(subcategories: readonly (string | null | undefined)[]): boolean {
  const kinds = subcategories.filter((slug): slug is string => Boolean(slug))
  return kinds.length > 0 && kinds.every((slug) => slug === 'festivals')
}

/** The languages a tour can be given in; shown with Intl.DisplayNames in the reader's language. */
export const TOUR_LANGUAGES: readonly string[] = [
  'ar',
  'en',
  'fr',
  'es',
  'it',
  'de',
  'pt',
  'ru',
  'zh',
  'hy',
  'tr',
]

/** Payload `options` for the tour languages (English names in the admin). */
export const tourLanguageOptions = TOUR_LANGUAGES.map((code) => ({
  label: new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code,
  value: code,
}))
