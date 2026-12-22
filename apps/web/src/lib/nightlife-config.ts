import {
  EVENT_TYPES,
  isNightlifeListing,
  NIGHTLIFE_EXTRA_UNITS,
  NIGHTLIFE_PRICE_UNITS,
  type EventNight,
  type EventType,
  type NightlifeConfig,
  type NightlifeExtra,
  type NightlifePackage,
} from '@vardenia/core'
import { hasHouseRules } from './nightlife-booking'
import type { OpeningHour } from './hours'

/**
 * A nightlife listing as the booking rules read it (17 December 2026): the
 * Payload rows of `nightlife` and `visit.eventNights` turned into the plain
 * shapes core/nightlife works on. Loose on purpose (it reads what the CMS
 * stores, depth 0): a row that cannot be used is dropped, never guessed.
 */

type Loose = Record<string, unknown>
const isRecord = (v: unknown): v is Loose =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const rows = (v: unknown): Loose[] => (Array.isArray(v) ? v.filter(isRecord) : [])
const text = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.trim() : null
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}
const id = (v: unknown): string | null =>
  typeof v === 'string' && v !== '' ? v : typeof v === 'number' ? String(v) : null

export function eventNightsOf(business: unknown): EventNight[] {
  const visit = isRecord(business) && isRecord(business.visit) ? business.visit : {}
  return rows(visit.eventNights).flatMap((row) => {
    const name = text(row.name)
    if (!name) return []
    const type = (EVENT_TYPES as readonly string[]).includes(String(row.type))
      ? (row.type as EventType)
      : null
    return [
      {
        id: id(row.id),
        name,
        type,
        day: text(row.day),
        date: text(row.date),
        startTime: text(row.startTime),
        closed: row.closed === true,
      },
    ]
  })
}

export function nightlifeConfigOf(business: unknown): NightlifeConfig {
  const group = isRecord(business) && isRecord(business.nightlife) ? business.nightlife : {}

  const tableTypes = rows(group.tableTypes).flatMap((row) => {
    const rowId = id(row.id)
    const name = text(row.name)
    if (!rowId || !name) return []
    return [
      {
        id: rowId,
        name,
        note: text(row.note),
        minSeats: num(row.minSeats),
        maxSeats: num(row.maxSeats),
      },
    ]
  })

  const packages = rows(group.packages).flatMap((row): NightlifePackage[] => {
    const rowId = id(row.id)
    const name = text(row.name)
    const price = num(row.price)
    if (!rowId || !name || price === null) return []
    const unit = (NIGHTLIFE_PRICE_UNITS as readonly string[]).includes(String(row.unit))
      ? (row.unit as NightlifePackage['unit'])
      : 'per-table'
    const nights = Array.isArray(row.nights)
      ? row.nights.filter((n): n is string => typeof n === 'string')
      : []
    const onTables = Array.isArray(row.tableTypes)
      ? row.tableTypes.filter((n): n is string => typeof n === 'string')
      : []
    return [
      {
        id: rowId,
        name,
        description: text(row.description),
        drinks: text(row.drinks),
        price,
        unit,
        minGuests: num(row.minGuests),
        maxGuests: num(row.maxGuests),
        nights,
        tableTypes: onTables,
        active: row.active !== false,
      },
    ]
  })

  const extras = rows(group.extras).flatMap((row): NightlifeExtra[] => {
    const rowId = id(row.id)
    const name = text(row.name)
    const price = num(row.price)
    if (!rowId || !name || price === null) return []
    const unit = (NIGHTLIFE_EXTRA_UNITS as readonly string[]).includes(String(row.unit))
      ? (row.unit as NightlifeExtra['unit'])
      : 'each'
    return [{ id: rowId, name, price, unit, active: row.active !== false }]
  })

  const r = isRecord(group.rules) ? group.rules : null
  const rules = r
    ? { minAge: num(r.minAge), dressCode: text(r.dressCode), holdMinutes: num(r.holdMinutes) }
    : null

  return { tableTypes, smokingSection: group.smokingSection === true, packages, extras, rules }
}

/** What the guest's booking form is given for a nightlife listing. */
export interface NightlifePublic {
  eventNights: EventNight[]
  /** Its opening hours, for the arrival times offered; empty when it lists none. */
  openingHours?: OpeningHour[]
  tableTypes: NonNullable<NightlifeConfig['tableTypes']>
  /** The guest may ask for the smoking section: the venue says it has one. */
  smokingSection?: boolean
  packages: NightlifePackage[]
  extras: NightlifeExtra[]
  rules: NonNullable<NightlifeConfig['rules']> | null
  /** Any table type, package or extra to choose from: no, and the form is two steps. */
  hasOptions: boolean
  /** The entry and minimum charge the venue lists (guestPrices), USD; shown as information only. */
  entryPrice?: number | null
  minimumCharge?: number | null
  /** The venue has a house rule the guest must accept (core hasHouseRules). */
  hasRules: boolean
}

/**
 * The public view of a nightlife listing, or null for any other kind. Only
 * active packages and extras; nothing staff-only is read here.
 */
export function nightlifePublicOf(listing: unknown): NightlifePublic | null {
  if (!isRecord(listing)) return null
  const subs = Array.isArray(listing.subcategories) ? (listing.subcategories as string[]) : []
  if (!isNightlifeListing(subs)) return null
  const config = nightlifeConfigOf(listing)
  const tableTypes = config.tableTypes ?? []
  const packages = (config.packages ?? []).filter((p) => p.active !== false)
  const extras = (config.extras ?? []).filter((e) => e.active !== false)
  const listed = rows(listing.guestPrices)
  const priceOf = (kind: string) => {
    const row = listed.find((r) => r.kind === kind)
    const value = row ? num(row.price) : null
    return value !== null && value > 0 ? value : null
  }
  return {
    eventNights: eventNightsOf(listing),
    openingHours: rows(listing.openingHours).map((row) => ({
      day: row.day as OpeningHour['day'],
      opens: text(row.opens),
      closes: text(row.closes),
      closed: row.closed === true,
    })),
    entryPrice: priceOf('entry'),
    minimumCharge: priceOf('minimum-charge'),
    tableTypes,
    smokingSection: config.smokingSection === true,
    packages,
    extras,
    rules: config.rules ?? null,
    hasOptions: tableTypes.length + packages.length + extras.length > 0,
    hasRules: hasHouseRules(config),
  }
}
