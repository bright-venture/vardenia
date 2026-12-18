import type { CollectionBeforeValidateHook } from 'payload'
import { websiteTown } from '@vardenia/core'

/**
 * Keep a listing's website town whole (core website-location).
 *
 * Nothing is copied from the magazine region and city (18 December 2026): a
 * listing's website location stays empty until the owner or staff pick the
 * place on Google (hooks/fillLocationFromPlace, which runs first) or type it.
 *
 * - A town written by hand becomes one of our cities' names when it is one
 *   ("bikfaiya" is Bikfaya, with its Arabic), and its filter slug is made from
 *   it. The slug is never taken from the browser.
 *
 * beforeValidate, so the region and town are there when publishing checks them.
 */
type Doc = {
  town?: unknown
  townAr?: unknown
  townSlug?: unknown
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value : null)

export const fillWebsiteLocation: CollectionBeforeValidateHook = ({ data, originalDoc }) => {
  if (!data) return data
  const d = data as Doc
  const saved = (originalDoc ?? {}) as Doc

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
