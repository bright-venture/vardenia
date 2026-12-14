import {
  quoteStay,
  stayCleaningNights,
  weekendNightsValue,
  type StayConfig,
  type StayPackageUnit,
} from '@vardenia/core/stay'
import type { StayDraft } from './partner-listing-edit'
import { plusDays, stayBreakdown, type BreakdownNight } from './stay-breakdown'

export { plusDays }

/**
 * "Check your prices" on the owner's Stay prices form (10 December 2026).
 *
 * The owner tries a stay and sees what a guest would pay with the values in
 * the form, before saving: each night by its date with the rate that priced
 * it, the extra guests, the cleaning fee, the total, and the nights kept empty
 * for cleaning. Priced by core quoteStay and nightRate, the functions the
 * booking itself uses, so the preview and the real price cannot disagree.
 * Client-safe: core by file only.
 */

/** A form value as a number, or null when blank or not a number. */
const amount = (value: string): number | null => {
  const trimmed = value.trim()
  if (trimmed === '') return null
  const n = Number(trimmed)
  return Number.isFinite(n) ? n : null
}

/** The draft as core reads a saved stay group. A package is known by its form key. */
export function stayConfigFromDraft(draft: StayDraft): StayConfig {
  return {
    nightlyPrice: amount(draft.nightlyPrice),
    includedGuests: amount(draft.includedGuests),
    maxGuests: amount(draft.maxGuests),
    extraGuestFee: amount(draft.extraGuestFee),
    minNights: amount(draft.minNights),
    childrenCountAsGuests: draft.childrenCountAsGuests,
    weekendPrice: amount(draft.weekendPrice),
    weekendNights: weekendNightsValue(draft.weekendNights),
    cleaningFee: amount(draft.cleaningFee),
    cleaningNights: amount(draft.cleaningNights),
    seasons: draft.seasons.map((row) => ({
      label: row.label,
      startsOn: row.startsOn,
      endsOn: row.endsOn,
      nightlyPrice: amount(row.nightlyPrice),
      weekendPrice: amount(row.weekendPrice),
    })),
    packages: draft.packages.map((row) => ({
      id: row.key,
      label: row.label,
      price: amount(row.price),
      unit: row.unit,
      active: true,
      nights: amount(row.nights),
      arrivalDay: row.arrivalDay === '' ? null : Number(row.arrivalDay),
      availableFrom: row.availableFrom || null,
      availableTo: row.availableTo || null,
    })),
  }
}

export type PreviewNight = BreakdownNight

export type StayPreview =
  | {
      ok: true
      /** Each night with its rate; empty when a package replaces the nights. */
      nights: PreviewNight[]
      /** The package chosen, priced. */
      package: { label: string; unit: StayPackageUnit; unitPrice: number; amount: number } | null
      /** Guests above the included number, per night. */
      extra: { guests: number; nights: number; fee: number; amount: number } | null
      cleaningFee: number | null
      total: number
      /** Nights kept empty before arrival and from the departure day, for cleaning. */
      emptyNights: string[]
    }
  | { ok: false; reason: PreviewRefusal }

export type PreviewRefusal =
  | 'no-price'
  | 'below-min-nights'
  | 'above-max-guests'
  | 'invalid-input'
  | 'package-nights'
  | 'package-arrival-day'
  | 'package-dates'

const PREVIEW_REFUSALS: readonly string[] = [
  'below-min-nights',
  'above-max-guests',
  'invalid-input',
  'package-nights',
  'package-arrival-day',
  'package-dates',
]

export function stayPreview(
  draft: StayDraft,
  {
    checkIn,
    nights,
    guests,
    packageKey,
  }: {
    checkIn: string
    nights: number
    guests: number
    packageKey?: string
  },
): StayPreview {
  const stay = stayConfigFromDraft(draft)
  const quote = quoteStay({
    nights,
    adults: guests,
    stay,
    checkIn,
    ...(packageKey ? { packageId: packageKey } : {}),
  })
  if (!quote.ok) {
    const reason = quote.reason
    return {
      ok: false,
      reason: PREVIEW_REFUSALS.includes(reason) ? (reason as PreviewRefusal) : 'no-price',
    }
  }
  const lines = stayBreakdown(stay, quote, checkIn)
  const chosen = packageKey ? draft.packages.find((row) => row.key === packageKey) : undefined
  const cleaning = stayCleaningNights(stay)
  const emptyNights = [
    ...Array.from({ length: cleaning }, (_, k) => plusDays(checkIn, -(cleaning - k))),
    ...Array.from({ length: cleaning }, (_, k) => plusDays(checkIn, nights + k)),
  ]
  return {
    ok: true,
    nights: lines.nights,
    package:
      lines.package && chosen
        ? {
            label: chosen.label,
            unit: lines.package.unit,
            unitPrice: lines.package.unitPrice,
            amount: lines.package.amount,
          }
        : null,
    extra: lines.extra,
    cleaningFee: lines.cleaningFee,
    total: lines.total,
    emptyNights,
  }
}

/** The next Thursday after `today` (YYYY-MM-DD), so a 3-night try shows a weekend. */
export function nextThursday(today: string): string {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay()
  return plusDays(today, (4 - weekday + 7) % 7 || 7)
}
