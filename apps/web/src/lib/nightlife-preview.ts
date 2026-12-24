import {
  eventNightFor,
  quoteNightlife,
  type EventNight,
  type NightlifeConfig,
  type NightlifeRefusal,
} from '@vardenia/core/nightlife'
import type { EventNightRow, NightlifeDraft, OpeningHourRow } from './partner-listing-edit'

/**
 * "Check what guests see" on a nightlife owner's setup form (24 December 2026).
 *
 * The owner tries a night, a table type and a number of guests, and sees which
 * packages a guest is offered with the values in the form, which are not and
 * why, and what the chosen one costs. Decided and priced by core
 * quoteNightlife, the function the booking itself uses, so the check and the
 * real booking cannot disagree. Client-safe: core by file only.
 */

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

/** A form value as a number, or null when blank or not a number. */
const amount = (value: string): number | null => {
  const trimmed = value.trim()
  if (trimmed === '') return null
  const n = Number(trimmed)
  return Number.isFinite(n) && n >= 0 ? n : null
}

/** A saved row by its id, one just added by its form key. */
const idOf = (row: { id: string | null; key: string }) => row.id ?? row.key

/** Rows a guest could not be shown yet: no name, or no price where one is needed. */
const complete = (row: { name: string; price: string }) =>
  row.name.trim() !== '' && amount(row.price) !== null

/**
 * The draft as core reads a saved setup. A package tied only to nights or
 * tables since removed stays tied, so it is not offered: the rule on saving.
 */
function configFromDraft(draft: NightlifeDraft): NightlifeConfig {
  const tables = draft.tableTypes.filter((row) => row.name.trim() !== '')
  return {
    tableTypes: tables.map((row) => ({
      id: idOf(row),
      name: row.name,
      minSeats: amount(row.minSeats),
      maxSeats: amount(row.maxSeats),
    })),
    packages: draft.packages.filter(complete).map((row) => ({
      id: idOf(row),
      name: row.name,
      price: amount(row.price) ?? 0,
      unit: row.unit,
      minGuests: amount(row.minGuests),
      maxGuests: amount(row.maxGuests),
      nights: row.nights,
      tableTypes: row.tableTypes,
      active: row.active,
    })),
    extras: draft.extras.filter(complete).map((row) => ({
      id: idOf(row),
      name: row.name,
      price: amount(row.price) ?? 0,
      unit: row.unit,
      active: row.active,
    })),
  }
}

export type PackageProblem =
  /** `gone`: every night or table it was tied to has been removed. */
  | { kind: 'incomplete' | 'off' | 'gone' }
  | { kind: 'nights' | 'tables'; names: string[] }
  | { kind: 'min' | 'max'; count: number }

export interface PackageCheck {
  id: string
  name: string
  price: number | null
  unit: 'per-table' | 'per-guest'
  /** Why a guest is not offered it; null when they are. */
  problem: PackageProblem | null
}

export interface PreviewLine {
  name: string
  unit: 'per-table' | 'per-guest' | 'each'
  price: number
  amount: number
}

export interface NightlifePreview {
  /** The event night that falls on this date. */
  event: string | null
  /** Why nobody can book it at all. */
  blocked: 'night-closed' | 'day-closed' | 'seats' | null
  tables: { id: string; name: string }[]
  packages: PackageCheck[]
  extras: { id: string; name: string }[]
  /** The chosen package and extra, priced. */
  lines: PreviewLine[]
  total: number
}

export function nightlifePreview(
  draft: NightlifeDraft,
  nights: readonly EventNightRow[],
  hours: readonly OpeningHourRow[],
  choice: { night: string; guests: number; table?: string; package?: string; extra?: string },
): NightlifePreview {
  const config = configFromDraft(draft)
  const eventNights: EventNight[] = nights.map((row) => ({
    id: idOf(row),
    name: row.name,
    day: row.day || null,
    date: row.date || null,
    closed: row.closed === true,
  }))
  const tables = (config.tableTypes ?? []).map(({ id, name }) => ({ id, name }))
  const table = tables.find((row) => row.id === choice.table) ?? tables[0]
  const quote = (more: { packageId?: string; extraId?: string } = {}) =>
    quoteNightlife({
      config,
      eventNights,
      night: choice.night,
      partySize: choice.guests,
      ...(table ? { tableType: table.id } : {}),
      ...more,
    })

  const weekday = DAYS[new Date(`${choice.night}T00:00:00Z`).getUTCDay()]
  // No hours filled in at all says nothing about this day.
  const shut = hours.length > 0 && !hours.some((row) => row.day === weekday && row.closed !== true)
  const bare = quote()
  const blocked = !bare.ok
    ? bare.reason === 'night-closed'
      ? 'night-closed'
      : 'seats'
    : shut
      ? 'day-closed'
      : null

  const why = (reason: NightlifeRefusal, id: string): PackageProblem => {
    const pack = config.packages?.find((row) => row.id === id)
    if (reason === 'package-not-offered') {
      const names = eventNights.filter((n) => n.id && pack?.nights?.includes(n.id))
      return names.length > 0
        ? { kind: 'nights', names: names.map((n) => n.name) }
        : { kind: 'gone' }
    }
    if (reason === 'package-not-on-table') {
      const names = tables.filter((row) => pack?.tableTypes?.includes(row.id))
      return names.length > 0
        ? { kind: 'tables', names: names.map((row) => row.name) }
        : { kind: 'gone' }
    }
    if (reason === 'party-outside-package') {
      const min = pack?.minGuests
      return typeof min === 'number' && choice.guests < min
        ? { kind: 'min', count: min }
        : { kind: 'max', count: pack?.maxGuests ?? 0 }
    }
    return { kind: 'off' }
  }

  const packages = draft.packages
    .filter((row) => row.name.trim() !== '' || row.price.trim() !== '')
    .map((row): PackageCheck => {
      const id = idOf(row)
      const result = complete(row) ? quote({ packageId: id }) : null
      return {
        id,
        name: row.name,
        price: amount(row.price),
        unit: row.unit,
        problem: !result
          ? { kind: 'incomplete' }
          : result.ok || blocked
            ? row.active
              ? null
              : { kind: 'off' }
            : why(result.reason, id),
      }
    })
  const extras = (config.extras ?? []).filter((row) => row.active !== false)

  const pack = packages.find((row) => row.id === choice.package && !row.problem)
  const extra = extras.find((row) => row.id === choice.extra)
  const priced = quote({
    ...(pack ? { packageId: pack.id } : {}),
    ...(extra ? { extraId: extra.id } : {}),
  })
  // Core gives the package's line first, then the extra's.
  const chosen = [pack, extra].filter((row) => row !== undefined)
  const lines = priced.ok
    ? chosen.map((row, i) => ({
        name: row.name,
        unit: row.unit,
        price: row.price ?? 0,
        amount: priced.lines[i]?.amount ?? 0,
      }))
    : []

  return {
    event: eventNightFor(eventNights, choice.night)?.name || null,
    blocked,
    tables,
    packages,
    extras: extras.map(({ id, name }) => ({ id, name })),
    lines,
    total: priced.ok ? priced.total : 0,
  }
}
