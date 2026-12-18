import { printedDescriptionProblem } from '@vardenia/core/placement-copy'
import type { PageLayout } from '@vardenia/core/page-layouts'
import { afterPlaceChange, formatMoney, toCents, type SubmissionView } from './place-payment-rules'
import type { PanelPlace } from './payment-panel'

/**
 * The screen model of "Change places" (admin, 2 December 2026): the places of a
 * form as staff edit them in memory until they press Save, what the new total
 * would be, whether the server would accept it (the same rule it uses), and
 * the body that is sent. Pure, so the rules the screen shows are tested.
 */

/** A free spot chosen with the pickers: where the place goes and what it costs now. */
export interface Spot {
  issue: number
  issueTitle: string
  governorate: string
  city: string | null
  layout: PageLayout
  listingNumber: number
  /** "Page 62, position 3". */
  page: string
  price: number
  downpaymentAmount: number
}

export type EditRow =
  | { key: string; kind: 'keep'; place: PanelPlace }
  | { key: string; kind: 'move'; place: PanelPlace; to: Spot }
  | { key: string; kind: 'remove'; place: PanelPlace }
  | {
      key: string
      kind: 'add'
      to: Spot
      description: string
      writeDescription: boolean
      /** Copy the photo of this place of the form onto the new one. */
      photoFrom: number | null
    }

export const initialRows = (places: readonly PanelPlace[]): EditRow[] =>
  places.map((place) => ({ key: `place-${place.id}`, kind: 'keep', place }))

const priceOf = (place: PanelPlace) => toCents(place.price ?? 0)

/** The total the form would have after the edit, in cents. */
export function newTotalCents(rows: readonly EditRow[], oldTotal: number): number {
  let total = toCents(oldTotal)
  for (const row of rows) {
    if (row.kind === 'remove') total -= priceOf(row.place)
    if (row.kind === 'move') total += toCents(row.to.price) - priceOf(row.place)
    if (row.kind === 'add') total += toCents(row.to.price)
  }
  return total
}

export const isChanged = (rows: readonly EditRow[], original: readonly PanelPlace[]): boolean => {
  const kept = rows.filter((row) => row.kind !== 'remove')
  if (rows.some((row) => row.kind !== 'keep')) return true
  return kept.some((row, i) => row.kind === 'keep' && row.place.id !== original[i]?.id)
}

export type Preview =
  | { ok: true; oldTotal: number; newTotal: number; status: string; steppedBack: boolean }
  | { ok: false; oldTotal: number; newTotal: number; message: string }

/** What the server would say to this edit, before the save. */
export function previewChange(rows: readonly EditRow[], view: SubmissionView): Preview {
  const oldTotal = view.price
  const newTotal = newTotalCents(rows, oldTotal) / 100
  if (rows.filter((row) => row.kind !== 'remove').length === 0) {
    return { ok: false, oldTotal, newTotal, message: 'The form needs at least one place.' }
  }
  for (const row of rows) {
    if (row.kind !== 'move' && row.kind !== 'add') continue
    const text =
      row.kind === 'move' ? row.place.description : row.writeDescription ? '' : row.description
    const message = printedDescriptionProblem(row.to.layout, text)
    if (message) return { ok: false, oldTotal, newTotal, message }
  }
  const verdict = afterPlaceChange({ view, entries: view.entries, oldTotal, newTotal })
  if ('code' in verdict) return { ok: false, oldTotal, newTotal, message: verdict.message }
  return { ok: true, oldTotal, newTotal, status: verdict.status, steppedBack: verdict.steppedBack }
}

const where = (spot: Spot) => ({
  issue: spot.issue,
  governorate: spot.governorate,
  ...(spot.city ? { city: spot.city } : {}),
  layout: spot.layout,
  listingNumber: spot.listingNumber,
})

/** The request body of the save. */
export function changeBody(args: {
  businessId: number | string
  rows: readonly EditRow[]
  original: readonly PanelPlace[]
  reason: string
  sendEmail: boolean
}) {
  return {
    businessId: args.businessId,
    reason: args.reason.trim(),
    sendEmail: args.sendEmail,
    baseIds: args.original.map((place) => Number(place.id)),
    places: args.rows.flatMap((row): Record<string, unknown>[] => {
      if (row.kind === 'remove') return []
      if (row.kind === 'keep') return [{ keep: Number(row.place.id) }]
      if (row.kind === 'move') return [{ move: Number(row.place.id), to: where(row.to) }]
      return [
        {
          add: where(row.to),
          description: row.writeDescription ? '' : row.description.trim(),
          writeDescription: row.writeDescription,
          photoFrom: row.photoFrom,
        },
      ]
    }),
  }
}

/** The total line: "$1000 -> $1250 (+$250)". */
export function totalWords(oldTotal: number, newTotal: number, currency: string): string {
  const diff = toCents(newTotal) - toCents(oldTotal)
  const sign = diff > 0 ? '+' : diff < 0 ? '-' : ''
  return `${formatMoney(oldTotal, currency)} -> ${formatMoney(newTotal, currency)}${diff === 0 ? ' (same)' : ` (${sign}${formatMoney(Math.abs(diff) / 100, currency)})`}`
}
