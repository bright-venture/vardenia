import type { CollectionBeforeValidateHook } from 'payload'
import { websiteFromMagazine, websiteTown } from '@vardenia/core'

/**
 * Keep a listing's website location whole (core website-location).
 *
 * - A listing with no website region yet (a new magazine listing, a branch
 *   split from a magazine form, one made before 18 December 2026) starts from
 *   its magazine region and city, so it is in the filters from the start. A pin
 *   picked later replaces it (hooks/fillLocationFromPlace, which runs first).
 * - A town written by hand becomes one of our cities' names when it is one
 *   ("bikfaiya" is Bikfaya, with its Arabic), and its filter slug is made from
 *   it. The slug is never taken from the browser.
 *
 * beforeValidate, so the region and town are there when publishing checks them.
 */
type Doc = {
  region?: unknown
  town?: unknown
  townAr?: unknown
  townSlug?: unknown
  governorate?: unknown
  city?: unknown
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value : null)

export const fillWebsiteLocation: CollectionBeforeValidateHook = ({ data, originalDoc }) => {
  if (!data) return data
  const d = data as Doc
  const saved = (originalDoc ?? {}) as Doc
  const pick = <K extends keyof Doc>(key: K) => (key in d ? d[key] : saved[key])

  if (!text(pick('region')) && !text(pick('town'))) {
    const from = websiteFromMagazine(text(pick('governorate')), text(pick('city')))
    if (from.region) {
      d.region = from.region
      d.town = from.town
      d.townAr = from.townAr
      d.townSlug = from.townSlug
      return data
    }
  }

  // A region with no town yet (a magazine listing whose city was left out, then
  // filled later): the magazine city's town, when it lies in that same region.
  if (!text(pick('town'))) {
    const from = websiteFromMagazine(text(pick('governorate')), text(pick('city')))
    if (from.town && from.region === text(pick('region'))) {
      d.town = from.town
      d.townAr = from.townAr
      d.townSlug = from.townSlug
      return data
    }
  }

  if ('town' in d) {
    const typed = text(d.town)
    // A new town keeps no Arabic from the old one.
    const typedAr =
      'townAr' in d ? text(d.townAr) : typed === text(saved.town) ? text(saved.townAr) : null
    const town = websiteTown(typed, typedAr)
    d.town = town.town
    d.townSlug = town.townSlug
    // Our own Arabic name for our cities; otherwise what was given (Google's or typed).
    d.townAr = town.townAr
  } else if ('townSlug' in d) {
    // Never from outside: the slug follows the saved town.
    d.townSlug = saved.townSlug ?? null
  }
  return data
}
