import { z } from './zod'
import { LOCALE_CODES } from './locales'
import { LISTING_GOVERNORATES } from './listing-numbers'
import { NAME_MAX, TAGLINE_MAX, PRINT_DESCRIPTION_MAX } from './placement-copy'
import { PAGE_LAYOUTS, type PageLayout } from './page-layouts'
import { GOVERNORATES } from './regions'
import { WEBSITE_REGIONS, type WebsiteRegionSlug } from './website-location'
import { CONTACT_FIELDS, checkContactValue, normaliseContact, type ContactField } from './contact'
import { isSubmittableKind, type SubmittableKindSlug } from './taxonomy'

/**
 * What a business owner submits on the public "add your place" form.
 *
 * Shared by the server route and the client form. Unknown keys are stripped
 * (zod's default), and the server relies on that: a smuggled `tier` or
 * `_status` never reaches the record.
 */

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const

/**
 * The schema's own messages that the form tells apart (form-model errorKind
 * matches them exactly). English, never shown: the form translates by kind.
 */
export const SUBMISSION_EMAIL_MESSAGE = 'must be an email address'
export const SUBMISSION_TIME_MESSAGE = 'use 24-hour time like 09:00'
/** 24-hour HH:MM; "24:00" is allowed (closing at midnight). Same rule as the Businesses collection. */
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/

/**
 * A blank text, time or number input submits '' (or null); for an optional
 * field that means "not given", so it becomes undefined before validation.
 */
const blankToUndefined = (value: unknown) =>
  value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value

const hhmm = z.preprocess(
  blankToUndefined,
  z.string().trim().regex(TIME_RE, SUBMISSION_TIME_MESSAGE).optional(),
)

/** Same loose, lowercased rule as booking-request.ts. */
const emailAddress = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'required')
  .max(254, 'too long')
  .refine((value) => {
    const parts = value.split('@')
    if (parts.length !== 2) return false
    const [local, domain] = parts
    if (!local || !domain) return false
    return domain.includes('.') && !/\s/.test(value)
  }, SUBMISSION_EMAIL_MESSAGE)

/** Optional text: an empty string counts as absent. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, 'too long')
    .optional()
    .transform((v) => (v ? v : undefined))

/** A public contact value: blank is absent, otherwise valid and normalised (handles become URLs). */
const contactValue = (field: ContactField) =>
  z.preprocess(
    blankToUndefined,
    z
      .string()
      .trim()
      .superRefine((value, ctx) => {
        const verdict = checkContactValue(field, value)
        if (!verdict.ok) ctx.addIssue({ code: 'custom', message: verdict.message })
      })
      .transform((value) => normaliseContact(field, value) as string)
      .optional(),
  )

/**
 * The public contact group of a listing, every field optional and checked and
 * normalised with the listing's own rules (core contact). Unknown keys are
 * refused. Used by the partner branch request (core brand).
 */
export const contactInputSchema = z.strictObject(
  Object.fromEntries(CONTACT_FIELDS.map((field) => [field, contactValue(field)])) as Record<
    ContactField,
    ReturnType<typeof contactValue>
  >,
)

/** One day of a listing's opening hours, as the Businesses `openingHours` array stores it. */
export const openingHourShape = {
  day: z.enum(DAYS),
  opens: hhmm,
  closes: hhmm,
  closed: z.boolean(),
}

/** A listing's opening hours (unknown keys in a row are stripped, zod's default). */
export const openingHoursInputSchema = z.array(z.object(openingHourShape)).max(7)

/** The message for a kind that is unknown or not open to submissions yet (hidden, coming soon). */
export const UNAVAILABLE_KIND_MESSAGE = 'this kind of place is not available yet'

/** How a business pays Vardenia for its place: Whish, or cash at the office. */
export const PAY_VARDENIA_METHODS = ['whish', 'cash'] as const
export type PayVardeniaMethod = (typeof PAY_VARDENIA_METHODS)[number]

/**
 * The most magazine places one form may reserve (1 December 2026): the first
 * place, sent in the top-level fields, and up to this many minus one more in
 * `morePlaces`. Each holds a number until the form is sent or abandoned, so
 * the cap keeps one owner from pinning a whole block.
 */
export const MAX_PLACES_PER_SUBMISSION = 10

/** The message for two places of one form on the same number of the same issue. */
export const DUPLICATE_PLACE_MESSAGE = 'this number is already one of your places'

/** A city that must belong to the governorate it came with (both optional checks). */
function checkCity(
  value: { governorate: string; city?: string | undefined },
  ctx: z.RefinementCtx,
  path: (string | number)[],
) {
  if (!value.city) return
  const gov = GOVERNORATES.find((g) => g.slug === value.governorate)
  if (!gov || !gov.cities.some((d) => d.slug === value.city)) {
    ctx.addIssue({ code: 'custom', path, message: 'is not in the chosen governorate' })
  }
}

// Apply the selected layout before trimming, just as the form's maxlength does.
function checkPrintedDescription(
  value: { layout: PageLayout; description?: string | undefined },
  ctx: z.RefinementCtx,
) {
  if (value.description && value.description.length > PRINT_DESCRIPTION_MAX[value.layout]) {
    ctx.addIssue({ code: 'custom', path: ['description'], message: 'too long' })
  }
}

const printedText = z.string().optional()
const trimPrintedText = <T extends { description?: string | undefined }>(value: T) => ({
  ...value,
  description: value.description?.trim() || undefined,
})

/**
 * One more magazine place on the same form (1 December 2026): its own issue,
 * place in that issue, layout, number and the description printed with it.
 * Read exactly like the first place's top-level fields: the server takes the
 * place as the issue decides it (core placeInIssue), never the browser's.
 */
export const extraPlaceSchema = z
  .object({
    issue: z.coerce.number().int().positive(),
    governorate: z.enum(LISTING_GOVERNORATES),
    city: z.preprocess(blankToUndefined, z.string().trim().max(64, 'too long').optional()),
    layout: z.enum(PAGE_LAYOUTS),
    listingNumber: z.coerce.number().int().positive(),
    description: printedText,
    requestDescription: z.boolean().optional(),
    // Which listing this place prints (11 December 2026): another branch of
    // the form's brand, with its own listing and QR code, or the same place
    // as an earlier one of the form (its number, 1 for the first). Without
    // either, the same place as the first, as before.
    newBranch: z.boolean().optional(),
    samePlaceAs: z.coerce.number().int().positive().optional(),
    // The branch's address, optional (the owner can add it later).
    address: optionalText(300).optional(),
  })
  .superRefine((value, ctx) => checkCity(value, ctx, ['city']))
  .superRefine(checkPrintedDescription)
  .transform(trimPrintedText)

export type ExtraPlace = z.infer<typeof extraPlaceSchema>

export const placeSubmissionSchema = z
  .object({
    name: z.string().max(NAME_MAX, 'too long').trim().min(1, 'required'),
    tagline: z
      .string()
      .max(TAGLINE_MAX, 'too long')
      .trim()
      .optional()
      .transform((v) => v || undefined),
    description: printedText,
    requestDescription: z.boolean().optional(),
    // One kind of place. The server derives the category from it (categoryOfKind).
    kind: z.custom<SubmittableKindSlug>(isSubmittableKind, UNAVAILABLE_KIND_MESSAGE),
    // The form is issue first (27 November 2026). For an issue that covers one
    // governorate the form sends the issue's own; the server never trusts it
    // there and takes the issue's (core placeInIssue).
    governorate: z.enum(LISTING_GOVERNORATES),
    // Asked only for an issue that covers one governorate, where it picks the
    // block of numbers; never for an All Lebanon issue, whose listings have no
    // city. The schema cannot know the issue's coverage: the server requires
    // it for such an issue and drops it otherwise.
    city: z.preprocess(blankToUndefined, z.string().trim().max(64, 'too long').optional()),
    // The first place's address, optional since 11 December 2026: each place
    // can be its own branch with its own address, and the owner can add it
    // later from the dashboard.
    address: optionalText(300),
    // How the owner will pay Vardenia (28 November 2026). Not the listing's
    // own payments (what its guests can pay with): the form no longer asks
    // those, and staff or the partner fill them in later.
    payVardenia: z.enum(PAY_VARDENIA_METHODS, 'required'),
    // Public contact: stored in the listing's `contact` group.
    publicPhone: contactValue('phone'),
    instagram: contactValue('instagram'),
    facebook: contactValue('facebook'),
    ownerName: z.string().trim().min(1, 'required').max(120, 'too long'),
    ownerEmail: emailAddress,
    ownerPhone: z.string().trim().min(1, 'required').max(40, 'too long'),
    // How much of the magazine the business buys; sets the price and the numbers offered.
    layout: z.enum(PAGE_LAYOUTS),
    issue: z.coerce.number().int().positive(),
    listingNumber: z.coerce.number().int().positive(),
    // The other places of the same form (1 December 2026). The top-level
    // issue, place, layout, number and description are the first place; each
    // entry here is one more, paid together with it on the same reference.
    morePlaces: z
      .array(extraPlaceSchema)
      .max(MAX_PLACES_PER_SUBMISSION - 1, 'too many')
      .optional()
      .transform((v) => v ?? []),
    locale: z.enum(LOCALE_CODES),
  })
  .superRefine(checkPrintedDescription)
  .superRefine((value, ctx) => {
    checkCity(value, ctx, ['city'])
    // One number of one issue is one place: the same one twice is refused.
    const seen = new Set([`${value.issue}:${value.listingNumber}`])
    value.morePlaces.forEach((place, i) => {
      const key = `${place.issue}:${place.listingNumber}`
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['morePlaces', i, 'listingNumber'],
          message: DUPLICATE_PLACE_MESSAGE,
        })
      }
      seen.add(key)
      // "Same place as" names an earlier place of this form (1 is the first;
      // this one is number i + 2).
      if (place.samePlaceAs !== undefined && place.samePlaceAs > i + 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['morePlaces', i, 'samePlaceAs'],
          message: 'must be an earlier place',
        })
      }
    })
  })
  .transform(trimPrintedText)

export type PlaceSubmission = z.infer<typeof placeSubmissionSchema>

/**
 * The website-only form (7 December 2026): a listing on the Vardenia website
 * with no magazine page (tier bronze). The same business, contact and owner
 * fields as the magazine form, without any issue, layout or number. Its
 * location is the website's (core website-location, 18 December 2026): the
 * place picked on Google, else the region chosen and the town typed. It has no
 * magazine region or city.
 *
 * `plan: 'website'` is what tells the two forms apart on the wire. It only
 * chooses the path: the server sets the tier itself, never from the request.
 */
const WEBSITE_REGION_ENUM = WEBSITE_REGIONS.map((r) => r.slug) as [
  WebsiteRegionSlug,
  ...WebsiteRegionSlug[],
]

export const websiteSubmissionSchema = z.object({
  plan: z.literal('website'),
  name: z.string().trim().min(1, 'required').max(160, 'too long'),
  tagline: optionalText(120),
  description: optionalText(2000),
  kind: z.custom<SubmittableKindSlug>(isSubmittableKind, UNAVAILABLE_KIND_MESSAGE),
  region: z.enum(WEBSITE_REGION_ENUM, 'required'),
  // Optional (18 December 2026): only the region is needed to publish.
  town: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().max(80, 'too long').optional(),
  ),
  townAr: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().max(80, 'too long').optional(),
  ),
  /** The place picked on Google; the server reads it again on save. */
  googlePlaceId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{10,300}$/, 'not a place id')
    .optional(),
  address: z.string().trim().min(1, 'required').max(300, 'too long'),
  payVardenia: z.enum(PAY_VARDENIA_METHODS, 'required'),
  publicPhone: contactValue('phone'),
  instagram: contactValue('instagram'),
  facebook: contactValue('facebook'),
  ownerName: z.string().trim().min(1, 'required').max(120, 'too long'),
  ownerEmail: emailAddress,
  ownerPhone: z.string().trim().min(1, 'required').max(40, 'too long'),
  locale: z.enum(LOCALE_CODES),
})

export type WebsiteSubmission = z.infer<typeof websiteSubmissionSchema>

/** Either form, as the routes read it. */
export type AnySubmission = PlaceSubmission | WebsiteSubmission

/** Whether a submission is the website-only form. */
export const isWebsiteSubmission = (input: AnySubmission): input is WebsiteSubmission =>
  'plan' in input && input.plan === 'website'
