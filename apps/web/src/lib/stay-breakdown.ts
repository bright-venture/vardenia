import {
  nightRate,
  roundMoney,
  type StayConfig,
  type StayPackageUnit,
  type StayQuote,
} from '@vardenia/core/stay'

/**
 * A guest house price, line by line (10 December 2026): each night by its
 * date with the rate that priced it (normal, weekend or a season), the
 * package, the extra guests, the cleaning fee and the total. Built from a
 * core quoteStay answer and nightRate, the functions the booking itself uses,
 * so the lines always add up to the total booked. Used by the owner's "Check
 * your prices" box (lib/stay-preview) and the guest's booking box (sent by
 * /booking/availability). Client-safe: core by file only.
 */

const DAY_MS = 86_400_000

/** YYYY-MM-DD plus `days`. */
export const plusDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)

export interface BreakdownNight {
  /** YYYY-MM-DD. */
  day: string
  price: number
  rate: 'standard' | 'weekend' | 'season'
  seasonLabel?: string
}

export interface StayBreakdown {
  /** Each night with its rate; empty when a package replaces the nights. */
  nights: BreakdownNight[]
  /** The package chosen, priced, known by its id. */
  package: { id: string; unit: StayPackageUnit; unitPrice: number; amount: number } | null
  /** Guests above the included number, per night. */
  extra: { guests: number; nights: number; fee: number; amount: number } | null
  cleaningFee: number | null
  total: number
}

export function stayBreakdown(
  stay: StayConfig | null | undefined,
  quote: Extract<StayQuote, { ok: true }>,
  checkIn: string,
): StayBreakdown {
  const packageLine = quote.lines.find((line) => line.kind === 'package')
  const extraLine = quote.lines.find((line) => line.kind === 'extra-guests')
  const cleaningLine = quote.lines.find((line) => line.kind === 'cleaning')
  const nights: BreakdownNight[] = packageLine
    ? []
    : Array.from({ length: quote.nights }, (_, i) => {
        const day = plusDays(checkIn, i)
        const rate = nightRate(stay, day)
        return {
          day,
          price: roundMoney(rate?.price ?? 0),
          rate: rate?.rate ?? 'standard',
          ...(rate?.seasonLabel ? { seasonLabel: rate.seasonLabel } : {}),
        }
      })
  return {
    nights,
    package: packageLine
      ? {
          id: packageLine.packageId ?? '',
          unit: packageLine.unit ?? 'per-stay',
          unitPrice: packageLine.unitPrice,
          amount: packageLine.amount,
        }
      : null,
    extra: extraLine
      ? {
          guests: quote.extraGuests,
          nights: quote.nights,
          fee: extraLine.unitPrice,
          amount: extraLine.amount,
        }
      : null,
    cleaningFee: cleaningLine ? cleaningLine.amount : null,
    total: quote.total,
  }
}
