import type { Locale } from '@vardenia/i18n'
import { fieldErrors } from '@vardenia/core/booking-request'
import { websiteSubmissionSchema } from '@vardenia/core/place-submission'
import { normaliseErrors } from './form-model'

/**
 * The website-only form as data (7 December 2026): its state, what it sends
 * and its check. Pure, so it is tested without a browser; WebsiteListingForm
 * only renders it. The same fields as the magazine form's business, place,
 * details and owner sections, without any issue, layout or number. Its
 * location is the website's (core website-location, 18 December 2026): the
 * place picked on Google fills the region and town, or the owner chooses the
 * region and types the town.
 *
 * Plain strings, built as `unknown` and checked with the schema the server
 * runs, as in form-model.
 */
export interface WebsiteFormState {
  name: string
  tagline: string
  description: string
  kind: string
  /** The website region and town; Google's Arabic town name; the place picked. */
  region: string
  town: string
  townAr: string
  googlePlaceId: string
  address: string
  payVardenia: '' | 'whish' | 'cash'
  publicPhone: string
  instagram: string
  facebook: string
  ownerName: string
  ownerEmail: string
  ownerPhone: string
}

export function initialWebsiteState(): WebsiteFormState {
  return {
    name: '',
    tagline: '',
    description: '',
    kind: '',
    region: '',
    town: '',
    townAr: '',
    googlePlaceId: '',
    address: '',
    payVardenia: '',
    publicPhone: '',
    instagram: '',
    facebook: '',
    ownerName: '',
    ownerEmail: '',
    ownerPhone: '',
  }
}

/** What the form sends as `data`: `plan: 'website'` picks the server's schema. */
export function buildWebsiteSubmission(state: WebsiteFormState, locale: Locale): unknown {
  return {
    plan: 'website',
    name: state.name,
    tagline: state.tagline,
    description: state.description,
    kind: state.kind,
    region: state.region,
    town: state.town,
    ...(state.townAr.trim() ? { townAr: state.townAr } : {}),
    ...(state.googlePlaceId ? { googlePlaceId: state.googlePlaceId } : {}),
    address: state.address,
    ...(state.payVardenia ? { payVardenia: state.payVardenia } : {}),
    publicPhone: state.publicPhone,
    instagram: state.instagram,
    facebook: state.facebook,
    ownerName: state.ownerName,
    ownerEmail: state.ownerEmail,
    ownerPhone: state.ownerPhone,
    locale,
  }
}

/**
 * The schema's verdict, keyed by input. An unchosen select fails as "not
 * available" or an enum error; to the owner it is simply not filled in yet.
 */
export function checkWebsiteSubmission(
  state: WebsiteFormState,
  locale: Locale,
): { ok: true; data: unknown } | { ok: false; errors: Record<string, string> } {
  const data = buildWebsiteSubmission(state, locale)
  const parsed = websiteSubmissionSchema.safeParse(data)
  if (parsed.success) return { ok: true, data }
  const errors = normaliseErrors(fieldErrors(parsed.error))
  for (const key of ['kind', 'region', 'town', 'payVardenia'] as const) {
    if (errors[key] && !state[key]) errors[key] = 'required'
  }
  return { ok: false, errors }
}

/** The four sections of the form, in order, and the inputs each holds. */
export const WEBSITE_PARTS: readonly (readonly (keyof WebsiteFormState)[])[] = [
  ['name', 'tagline', 'description', 'kind'],
  ['region', 'town', 'address'],
  ['payVardenia', 'publicPhone', 'instagram', 'facebook'],
  ['ownerName', 'ownerEmail', 'ownerPhone'],
]

/** The first section with an error, to go back to it; null when none has one. */
export function firstPartWithError(errors: Record<string, string>): number | null {
  const index = WEBSITE_PARTS.findIndex((part) => part.some((key) => key in errors))
  return index >= 0 ? index : null
}

/** The errors of one section only, so Next stops on its own mistakes and no others. */
export function partErrors(errors: Record<string, string>, part: number): Record<string, string> {
  const keys = WEBSITE_PARTS[part] ?? []
  return Object.fromEntries(
    Object.entries(errors).filter(([key]) => (keys as readonly string[]).includes(key)),
  )
}
