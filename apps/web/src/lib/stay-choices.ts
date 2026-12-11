import type { StayPackageView } from './listing-public'

/**
 * What a guest can pick on a guest house booking form (10 December 2026), so a
 * choice that cannot be booked is never offered rather than refused after:
 * the nights from the owner's minimum stay (and exactly a package's nights),
 * the people up to the owner's maximum, and the arrival days a package allows
 * (its day of the week and the dates it is offered). The server still checks
 * every rule (core quoteStay); this only keeps the form honest. Client-safe.
 */

const DAY_MS = 86_400_000

const plusDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

/** The owner's Stay prices limits, when set. */
export interface StayLimits {
  minNights: number | null
  maxGuests: number | null
}

export type PackageRules = Pick<
  StayPackageView,
  'nights' | 'arrivalDay' | 'availableFrom' | 'availableTo'
>

/**
 * The nights to offer: the listing's own list, from the minimum stay on. A
 * package for exactly N nights offers N only.
 */
export function stayNightOptions(
  base: readonly number[],
  limits: StayLimits | null | undefined,
  pack: PackageRules | null | undefined,
): number[] {
  if (pack?.nights) return [pack.nights]
  const min = limits?.minNights ?? 1
  const kept = base.filter((n) => n >= min)
  return kept.length > 0 ? kept : [...base]
}

/** The people to offer: the listing's range, capped at the owner's maximum. */
export function stayPartyOptions(
  minParty: number,
  maxParty: number,
  limits: StayLimits | null | undefined,
): number[] {
  const max = Math.max(1, Math.min(maxParty, limits?.maxGuests ?? maxParty, 50))
  const min = Math.min(Math.max(1, minParty), max)
  return Array.from({ length: max - min + 1 }, (_, i) => min + i)
}

/** Whether a stay arriving on `day` for `nights` nights fits the package. */
export function packageAllowsArrival(
  pack: PackageRules | null | undefined,
  day: string,
  nights: number,
): boolean {
  if (!pack || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return true
  if (pack.arrivalDay !== null && new Date(`${day}T00:00:00Z`).getUTCDay() !== pack.arrivalDay) {
    return false
  }
  if (pack.availableFrom !== null && day < pack.availableFrom) return false
  if (pack.availableTo !== null && plusDays(day, Math.max(1, nights) - 1) > pack.availableTo) {
    return false
  }
  return true
}

/** The first arrival day from `from` to `to` that fits the package, or null. */
export function firstPackageArrival(
  pack: PackageRules,
  nights: number,
  from: string,
  to: string,
): string | null {
  let day = pack.availableFrom !== null && pack.availableFrom > from ? pack.availableFrom : from
  for (let i = 0; i < 800 && day <= to; i++, day = plusDays(day, 1)) {
    if (packageAllowsArrival(pack, day, nights)) return day
  }
  return null
}
