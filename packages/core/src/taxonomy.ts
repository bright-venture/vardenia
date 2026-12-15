/**
 * The Vardenia directory taxonomy.
 *
 * This is the single source of truth. The CMS seeds its `categories` collection
 * from here, the web filters render from here, and the mobile app's browse tabs
 * read from here - so a category can never exist on one surface and not another.
 *
 * Adding a category: append to this file, then run `pnpm --filter web seed:taxonomy`.
 * Never delete a slug that has shipped - retire it with `retired: true` instead,
 * or you break every printed QR code pointing at that category page.
 *
 * # The October 2026 list, and the one time slugs were deleted
 *
 * Six sections and sixteen kinds of place, down from seven and fifty-seven.
 * The long list described a directory Vardenia might one day have; this one
 * describes the one it has and sells.
 *
 * The old slugs were deleted outright rather than retired, which the rule above
 * forbids. It was safe exactly once: before launch, with no link to a category
 * in anybody's hands and no QR code aimed at one. The migration that did it
 * moved every listing and every saved version onto this list first, then rebuilt
 * the Postgres enums without the old values. From launch on, the rule holds.
 *
 * # Bookable or advertised
 *
 * `bookable` says whether a kind of place can take bookings through Vardenia at
 * all. Hotels, restaurants, tours and drivers can; a mall, a café, a festival or
 * a historic site is listed and advertised but never booked. A listing may turn
 * booking on only when one of its kinds of place is bookable - see
 * `canTakeBookings`.
 */

export interface SubCategory {
  slug: string
  en: string
  ar: string
  /** Takes bookings through Vardenia. Absent means listed and advertised only. */
  bookable?: boolean
  retired?: boolean
}

export interface Category {
  slug: string
  en: string
  ar: string
  /** Lucide icon name, used by web and mobile alike. */
  icon: string
  children: SubCategory[]
  retired?: boolean
}

export const TAXONOMY = [
  {
    slug: 'hospitality',
    en: 'Hospitality',
    ar: 'الضيافة',
    icon: 'bed-double',
    children: [
      { slug: 'hotels', en: 'Hotels', ar: 'فنادق', bookable: true },
      { slug: 'getaways', en: 'Getaways', ar: 'استراحات', bookable: true },
    ],
  },
  {
    slug: 'food-and-beverage',
    en: 'Food & Beverage',
    ar: 'المأكولات والمشروبات',
    icon: 'utensils',
    children: [
      { slug: 'restaurants', en: 'Restaurants', ar: 'مطاعم', bookable: true },
      { slug: 'cafes', en: 'Cafes', ar: 'مقاهي' },
      // Day pool-and-water resorts; see the importer's note on the Chouf file.
      { slug: 'pools', en: 'Pools', ar: 'مسابح' },
      { slug: 'nightlife', en: 'Nightlife', ar: 'الحياة الليلية', bookable: true },
    ],
  },
  {
    slug: 'tourism',
    en: 'Tourism',
    ar: 'السياحة',
    icon: 'mountain-snow',
    children: [
      { slug: 'historic-sites', en: 'Historic Sites', ar: 'مواقع تاريخية' },
      { slug: 'guided-tours', en: 'Guided Tours', ar: 'جولات مع مرشد', bookable: true },
      { slug: 'festivals', en: 'Festivals', ar: 'مهرجانات' },
      { slug: 'activities', en: 'Activities', ar: 'أنشطة' },
    ],
  },
  {
    slug: 'weddings',
    en: 'Weddings',
    ar: 'الأعراس',
    icon: 'heart',
    children: [{ slug: 'event-planners', en: 'Event Planners', ar: 'منظمو مناسبات' }],
  },
  {
    slug: 'lifestyle',
    en: 'Lifestyle',
    ar: 'نمط الحياة',
    icon: 'sparkles',
    children: [
      { slug: 'malls', en: 'Malls', ar: 'مراكز تسوق' },
      { slug: 'gyms', en: 'Gyms', ar: 'نوادي رياضية' },
    ],
  },
  {
    slug: 'transportation',
    en: 'Transportation',
    ar: 'النقل',
    icon: 'car-front',
    children: [
      { slug: 'car-rental', en: 'Car Rental', ar: 'تأجير سيارات', bookable: true },
      {
        slug: 'airport-transfers',
        en: 'Airport Transfers',
        ar: 'نقل من وإلى المطار',
        bookable: true,
      },
      { slug: 'private-drivers', en: 'Private Drivers', ar: 'سائقون خاصون' },
    ],
  },
  // Services and Other (2 December 2026): listed, never booked. One kind each,
  // named like the section, so the form offers them as one choice; real kinds
  // can be added under them later.
  {
    slug: 'services',
    en: 'Services',
    ar: 'خدمات',
    icon: 'briefcase',
    children: [{ slug: 'services', en: 'Services', ar: 'خدمات' }],
  },
  {
    slug: 'other',
    en: 'Other',
    ar: 'أخرى',
    icon: 'shapes',
    children: [{ slug: 'other', en: 'Other', ar: 'أخرى' }],
  },
] as const satisfies readonly Category[]

export type CategorySlug = (typeof TAXONOMY)[number]['slug']

/**
 * Widened view of the same data. `TAXONOMY` keeps literal types so slugs can be
 * used as a union; consumers that just want to iterate should use this, or
 * TypeScript will insist that optional fields like `retired` don't exist.
 */
export const CATEGORIES: readonly Category[] = TAXONOMY

/** Flat lookup of every subcategory slug to its parent category slug. */
export const SUBCATEGORY_PARENT: Record<string, CategorySlug> = Object.fromEntries(
  TAXONOMY.flatMap((category) =>
    category.children.map((child) => [child.slug, category.slug] as const),
  ),
)

export const CATEGORY_SLUGS: readonly string[] = TAXONOMY.map((c) => c.slug)

export function findCategory(slug: string): Category | undefined {
  return TAXONOMY.find((c) => c.slug === slug)
}

export function isActiveCategory(slug: string): boolean {
  const category = findCategory(slug)
  return category !== undefined && category.retired !== true
}

const SUBCATEGORIES: readonly SubCategory[] = CATEGORIES.flatMap((c) => c.children)

/**
 * Coming soon (25 November 2026, the owner's decision): booking is built for
 * hotels, getaways and restaurants only, so the other kinds marked `bookable`
 * wait.
 *
 * - `BOOKING_COMING_SOON_KINDS`: kinds whose booking is not open yet. They do
 *   not take bookings (isBookableSubcategory); their listings stay visible,
 *   with a "Booking coming soon" note on the page: nightlife, guided tours,
 *   car rental and airport transfers. Activities are not on the list: they are
 *   a listing only, with no booking and no note (confirmed 15 December 2026).
 * - `COMING_SOON_CATEGORIES`: whole categories not open yet (Getting Around).
 *   Their listings are hidden from the public (access/index, PUBLISHED_SQL)
 *   and their section page shows a Coming soon banner. Weddings left the list
 *   on 14 December 2026: its page is a request form (REQUEST_ONLY_CATEGORIES).
 *
 * 14 December 2026, the owner's list: Nightlife will book (its flow is decided
 * later) and Guided Tours will get a flow built on the activity listings, so
 * both wait here with Car Rental and Airport Transfers. Activities, Event
 * Planners (Weddings is a request form) and Private Drivers (a request form
 * later, like Event Staff) are listed only, never booked. Cafes, Pools,
 * Festivals, Historic Sites, Malls, Gyms and Services never book.
 *
 * To open one later, take it out of its list.
 */
export const BOOKING_COMING_SOON_KINDS: readonly string[] = [
  'nightlife',
  'guided-tours',
  'car-rental',
  'airport-transfers',
]

export const COMING_SOON_CATEGORIES: readonly CategorySlug[] = ['transportation']

/**
 * Sections that are a request form, not listings (14 December 2026: Weddings,
 * a wedding planner requested from the Vardenia team, like Event Staff). The
 * section is open; its listings stay hidden from the public, as before.
 */
export const REQUEST_ONLY_CATEGORIES: readonly CategorySlug[] = ['weddings']

export function isComingSoonCategory(slug: string | null | undefined): boolean {
  return Boolean(slug) && (COMING_SOON_CATEGORIES as readonly string[]).includes(slug as string)
}

/**
 * Sections seen only by the team for now (2 December 2026: Other). A business
 * can still choose it on the magazine form, and staff see its listings in the
 * admin, but the public site shows neither the section (menus, home page, its
 * page, the sitemap: lib/hidden-pages treats it as hidden) nor its listings
 * (access/index, PUBLISHED_SQL). To open it, take it out of this list.
 */
export const ADMIN_ONLY_CATEGORIES: readonly CategorySlug[] = ['other']

export function isAdminOnlyCategory(slug: string | null | undefined): boolean {
  return Boolean(slug) && (ADMIN_ONLY_CATEGORIES as readonly string[]).includes(slug as string)
}

/** Categories whose listings the public never sees: coming soon, or admin only. */
export const NOT_PUBLIC_CATEGORIES: readonly CategorySlug[] = [
  ...COMING_SOON_CATEGORIES,
  ...REQUEST_ONLY_CATEGORIES,
  ...ADMIN_ONLY_CATEGORIES,
]

/** A listing with a kind whose booking is coming soon and no kind that books today. */
export function hasBookingComingSoon(
  subcategories: readonly (string | null | undefined)[],
): boolean {
  return (
    !canTakeBookings(subcategories) &&
    subcategories.some(
      (slug) => Boolean(slug) && BOOKING_COMING_SOON_KINDS.includes(slug as string),
    )
  )
}

/** True for a kind of place that can take bookings through Vardenia today. */
export function isBookableSubcategory(slug: string | null | undefined): boolean {
  if (!slug) return false
  if (BOOKING_COMING_SOON_KINDS.includes(slug)) return false
  const found = SUBCATEGORIES.find((child) => child.slug === slug)
  return found?.bookable === true && found.retired !== true
}

/**
 * Whether a listing filed under these kinds of place may turn booking on.
 *
 * One bookable kind is enough: a hotel that also runs a pool is still a hotel
 * that takes rooms.
 */
export function canTakeBookings(subcategories: readonly (string | null | undefined)[]): boolean {
  return subcategories.some(isBookableSubcategory)
}

/**
 * The kinds of place that sell rooms by room type (17 November 2026).
 *
 * A hotel lists its room types (Standard, Deluxe, Suite), each with a number
 * of rooms, and a guest books rooms of those types for nights. Every other
 * bookable kind keeps the single capacity number it always had.
 *
 * Getaways left this list on 20 November 2026 (Task 6): a guest house is sold
 * as a whole property, see WHOLE_PROPERTY_SUBCATEGORIES and core/stay.
 */
export const ROOM_TYPE_SUBCATEGORIES = ['hotels'] as const

/**
 * Whether a listing filed under these kinds of place may have room types.
 *
 * Never for a getaway, even one also filed as a hotel: a whole-property stay
 * comes first (Task 6), so its bookings are never split between rooms and the
 * whole house, which would let both be sold for the same night. The Businesses
 * collection refuses that combination on save as well (hooks/guardKindFields).
 */
export function canHaveRoomTypes(subcategories: readonly (string | null | undefined)[]): boolean {
  return (
    !isWholePropertyStay(subcategories) &&
    subcategories.some(
      (slug) => !!slug && (ROOM_TYPE_SUBCATEGORIES as readonly string[]).includes(slug),
    )
  )
}

/**
 * The kinds of place booked as one whole property (20 November 2026).
 *
 * A guest house, villa or chalet: one stay at a time for some nights, priced
 * per night with an included-guest count and optional packages (the listing's
 * `stay` group, core/stay). No room types.
 */
export const WHOLE_PROPERTY_SUBCATEGORIES = ['getaways'] as const

/** Whether a listing filed under these kinds of place is booked as a whole property. */
export function isWholePropertyStay(
  subcategories: readonly (string | null | undefined)[] | null | undefined,
): boolean {
  return (subcategories ?? []).some(
    (slug) => !!slug && (WHOLE_PROPERTY_SUBCATEGORIES as readonly string[]).includes(slug),
  )
}

/** True when any kind of place in this category can be booked. */
export function categoryTakesBookings(category: string | null | undefined): boolean {
  const found = category ? findCategory(category) : undefined
  return (found?.children ?? []).some((child) => isBookableSubcategory(child.slug))
}

/**
 * The kinds of place a business owner may submit on the public "add your place"
 * form (23 November 2026). One shared list: the schema refuses anything else and
 * the form offers exactly these.
 *
 * The twelve kinds the printed magazine carries (29 November 2026). Two of
 * them, guided-tours and activities, have their booking coming soon: for now
 * such a place is only its basic details. The kinds of the sections hidden as
 * coming soon (Weddings: event-planners; Getting Around: car-rental,
 * airport-transfers, private-drivers) are not offered and are refused.
 */
export const SUBMITTABLE_KIND_SLUGS = [
  'hotels',
  'getaways',
  'restaurants',
  'cafes',
  'pools',
  'nightlife',
  'historic-sites',
  'festivals',
  'malls',
  'gyms',
  // Booking is coming soon for these, but a listing can still be added: they
  // are basic details for now (a business has no real account yet).
  'guided-tours',
  'activities',
  // The two sections without kinds of their own (2 December 2026).
  'services',
  'other',
] as const

export type SubmittableKindSlug = (typeof SUBMITTABLE_KIND_SLUGS)[number]

export function isSubmittableKind(slug: unknown): slug is SubmittableKindSlug {
  return typeof slug === 'string' && (SUBMITTABLE_KIND_SLUGS as readonly string[]).includes(slug)
}

/** The category a kind of place belongs to, or undefined for an unknown slug. */
export function categoryOfKind(slug: string): CategorySlug | undefined {
  return SUBCATEGORY_PARENT[slug]
}

/** The submittable kinds grouped by category, in taxonomy order; empty categories are left out. */
export function submittableKindsByCategory(): Array<{
  category: Category
  kinds: SubCategory[]
}> {
  return CATEGORIES.map((category) => ({
    category,
    kinds: category.children.filter((child) => isSubmittableKind(child.slug)),
  })).filter((group) => group.kinds.length > 0)
}
