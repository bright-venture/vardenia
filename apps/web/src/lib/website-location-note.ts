// Subpaths, not the package root: this runs in the partner form in the
// browser, and the root would ship Zod (lib/client-imports.test).
import { GOVERNORATES } from '@vardenia/core/regions'
import {
  magazineMismatch,
  ourCityForTown,
  websiteFromMagazine,
  websiteRegionName,
} from '@vardenia/core/website-location'
import type { Locale } from '@vardenia/i18n'
import { cityLabel, governorateLabel } from './labels'

/**
 * The note under a magazine listing's pin when the pin is not where its
 * magazine place is (18 December 2026). Nothing is refused: the owner may put
 * the pin anywhere, the website shows the pin, and the magazine still prints
 * its own region and city.
 *
 * `pin` is the magazine region and city Google's place maps to (the place
 * lookup gives them), when a place was just picked. Without it they are worked
 * out from the town and region already on the listing.
 *
 * Client-safe: core and labels only.
 */
export interface MagazineLocation {
  governorate: string | null
  city: string | null
}

export function magazineNote(args: {
  magazine: MagazineLocation | null
  region: string
  town: string
  townAr?: string
  locale: Locale | string
  pin?: MagazineLocation | null
}): { magazine: string; pin: string; noTown?: true } | null {
  const { magazine, region, town, locale } = args
  if (!magazine?.governorate) return null

  let differs: 'region' | 'city' | null
  if (args.pin) {
    differs = magazineMismatch(args.pin, magazine)
  } else {
    if (!region && !town.trim()) return null
    const ours = town.trim() ? ourCityForTown(town) : null
    const parent = ours
      ? (GOVERNORATES.find((g) => g.cities.some((c) => c.slug === ours.slug))?.slug ?? null)
      : null
    const expected = websiteFromMagazine(magazine.governorate, magazine.city).region
    if (parent && parent !== magazine.governorate) differs = 'region'
    else if (region && expected && region !== expected) differs = 'region'
    else if (magazine.city && (ours?.slug ?? null) !== magazine.city) differs = 'city'
    else differs = null
  }
  if (!differs) return null

  const lang = locale as Locale
  const magazineName =
    (magazine.city ? cityLabel(magazine.city, lang) : '') ||
    governorateLabel(magazine.governorate, lang)
  const townName = (locale === 'ar' && args.townAr?.trim()) || town.trim()
  // No town from Google (21 December 2026): naming only the region read as if
  // the pin were elsewhere ("Broummana, but this pin is in Mount Lebanon").
  // In the magazine place's own region, ask for the town instead.
  const home = websiteFromMagazine(magazine.governorate, magazine.city).region
  if (!townName && (!region || region === home)) {
    return { magazine: magazineName, pin: '', noTown: true }
  }
  const pinName = townName || websiteRegionName(region, locale)
  if (!pinName) return null
  return { magazine: magazineName, pin: pinName }
}

/** Whether a listing carries a magazine place: a magazine form, or a branch split from one. */
export function isMagazineListing(doc: {
  submission?: { status?: unknown; plan?: unknown } | null
  paidWith?: unknown
}): boolean {
  const s = doc.submission
  return Boolean((s && s.status && s.plan !== 'website') || doc.paidWith)
}
