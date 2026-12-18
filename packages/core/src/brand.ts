import { z } from './zod'
import { WEBSITE_REGIONS, type WebsiteRegionSlug } from './website-location'
import { isValidPoint, mapsUrlProblem } from './maps-link'
import { LOCALE_CODES } from './locales'
import { contactInputSchema, openingHourShape } from './place-submission'

/**
 * Brands and their branches (Task 9, 21 November 2026; every service since
 * 11 December 2026).
 *
 * A brand groups the branches of one place: a restaurant, a hotel, a café. Each branch is an ordinary
 * listing with its own place, hours and reservations; the brand only names
 * them together. A partner adds a branch from a restaurant they already own
 * (apps/web lib/branches); the team reviews, sets tier and contract, and
 * publishes it.
 */

/** Most listings one brand holds, the first (source) listing included. */
export const MAX_BRANCHES_PER_BRAND = 20

/** Most branches one partner may add in any 24 hours. */
export const MAX_NEW_BRANCHES_PER_DAY = 5

/**
 * Kinds of place that never have branches: a historic site is one place
 * (15 December 2026). A listing filed under one of these and another kind
 * still may.
 */
export const BRANCHLESS_KINDS: readonly string[] = ['historic-sites']

/**
 * Any listing of a kind may belong to a brand (restaurants only until 11
 * December 2026), except one that is only a branchless kind (historic sites,
 * since 15 December 2026). A listing with no kind yet may not.
 */
export function canHaveBrand(subcategories: readonly string[] | null | undefined): boolean {
  return (
    Array.isArray(subcategories) &&
    subcategories.length > 0 &&
    !subcategories.every((slug) => BRANCHLESS_KINDS.includes(slug))
  )
}

/**
 * The kind of place a brand holds: its listings' category (Stay, Eat & Drink,
 * Experiences...). One brand holds one kind, so a group with a hotel and a
 * restaurant has two brands, and a brand card never counts a restaurant among
 * a hotel's branches. Null when unknown.
 */
export function brandKindOf(category: unknown): string | null {
  return typeof category === 'string' && category.trim() !== '' ? category : null
}

const blankToUndefined = (value: unknown) =>
  value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value

/**
 * What a partner sends to add a branch (`POST /partner-data/branches`).
 *
 * STRICT: an unknown key is refused (400 naming it), at the top level, inside
 * `contact` and inside an opening-hours row. So a body carrying `tier`,
 * `_status`, `slug`, `booking`, `qrCode`, `brand` or anything else fails
 * loudly. The server builds the listing from an explicit allow-list as well,
 * so this is the first of two walls, not the only one.
 *
 * A map link or a point is required (both may be sent; the link wins when it
 * carries coordinates, as on the listing). A branch is a website listing:
 * its region and town are the website's (core website-location), from the
 * Google place or typed when Google gives none (18 December 2026).
 */
const WEBSITE_REGION_ENUM = WEBSITE_REGIONS.map((r) => r.slug) as [
  WebsiteRegionSlug,
  ...WebsiteRegionSlug[],
]

export const branchRequestSchema = z
  .strictObject({
    sourceListingId: z.number().int().positive(),
    /** The branch's full name, e.g. "Cafe Nour Jounieh". */
    name: z.string().trim().min(1, 'required').max(160, 'too long'),
    region: z.enum(WEBSITE_REGION_ENUM),
    // Optional (18 December 2026): only the region is needed to publish. A
    // magazine listing with no city has no town until one is typed or pinned.
    town: z.preprocess(blankToUndefined, z.string().trim().max(80, 'too long').optional()),
    townAr: z.preprocess(blankToUndefined, z.string().trim().max(80, 'too long').optional()),
    address: z.string().trim().min(1, 'required').max(300, 'too long'),
    mapUrl: z.preprocess(
      blankToUndefined,
      z
        .string()
        .trim()
        .superRefine((value, ctx) => {
          const problem = mapsUrlProblem(value)
          if (problem) ctx.addIssue({ code: 'custom', message: problem })
        })
        .optional(),
    ),
    location: z
      .tuple([z.number(), z.number()])
      .refine(isValidPoint, 'must be a point in Lebanon: longitude then latitude')
      .optional(),
    /** The Google place picked in the search box; the server reads it again. */
    googlePlaceId: z
      .string()
      .regex(/^[A-Za-z0-9_-]{10,300}$/, 'not a place id')
      .optional(),
    openingHours: z.array(z.strictObject(openingHourShape)).max(7).optional(),
    contact: contactInputSchema.optional(),
    /** The language of the confirmation email to the partner. */
    locale: z.enum(LOCALE_CODES).optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.mapUrl && !value.location && !value.googlePlaceId) {
      ctx.addIssue({
        code: 'custom',
        path: ['mapUrl'],
        message: 'paste a Google Maps link or give the map point',
      })
    }
  })

export type BranchRequest = z.infer<typeof branchRequestSchema>
