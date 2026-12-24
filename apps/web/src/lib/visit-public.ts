import {
  ACTIVITY_LEVEL_SLUGS,
  ACTIVITY_TYPE_SLUGS,
  TOUR_LANGUAGES,
  visitFieldsFor,
} from '@vardenia/core/attributes'
import { GOVERNORATES } from '@vardenia/core/regions'
import { DAY_ORDER, type DayKey } from './hours'

/**
 * What the listing page shows under Visit details (15 December 2026), from
 * the listing's `visit` group, only for the fields its kind of place states
 * (core visitFieldsFor): a value left from an earlier kind stays hidden.
 *
 * Festival editions: the ones not over yet, soonest first; when every
 * edition is past, only the latest, marked as the last edition.
 */
export type VisitView = {
  editions: {
    startsOn: string
    endsOn: string
    now: boolean
    lineup: string | null
    /** The edition's kinds of ticket, cheapest first. */
    tickets: { name: string; price: number }[]
  }[]
  lastEditionOnly: boolean
  lineup: string | null
  ticketUrl: string | null
  meetingPoint: string | null
  departures: { day: DayKey; times: string[] }[]
  durationHours: number | null
  maxGroupSize: number | null
  languages: string[]
  included: string | null
  season: { from: number; to: number } | null
  /** Weekly nights in week order, then dated nights not past yet, soonest first. */
  eventNights: { name: string; day: DayKey | null; date: string | null; details: string | null }[]
  serviceType: string | null
  /** Governorate slugs, in the GOVERNORATES order. */
  areaServed: string[]
  /** Activities: the kinds ticked, in the core ACTIVITY_TYPES order. */
  activityTypes: string[]
  /** Activities: the price list, in the owner's order. */
  activityOffers: {
    name: string
    activityType: string | null
    durationHours: number | null
    minAge: number | null
    level: string | null
    price: number
    childPrice: number | null
  }[]
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null
const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null
const rows = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.filter((row): row is Record<string, unknown> => typeof row === 'object' && row !== null)
    : []

/**
 * When the kitchen and the bar stop serving, for the lines beside the opening
 * hours. Only for the kinds that state them; null when not set.
 */
export function serviceTimesOf(listing: { subcategories?: unknown; visit?: unknown }): {
  kitchen: string | null
  bar: string | null
} {
  const kinds = Array.isArray(listing.subcategories)
    ? listing.subcategories.filter((slug): slug is string => typeof slug === 'string')
    : []
  const fields = visitFieldsFor(kinds)
  const visit = (
    typeof listing.visit === 'object' && listing.visit !== null ? listing.visit : {}
  ) as Record<string, unknown>
  const time = (field: 'kitchenClosesAt' | 'barClosesAt') => {
    const value = fields.includes(field) ? text(visit[field]) : null
    return value && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null
  }
  return { kitchen: time('kitchenClosesAt'), bar: time('barClosesAt') }
}

export function visitView(
  listing: { subcategories?: unknown; visit?: unknown },
  today: string,
): VisitView | null {
  const kinds = Array.isArray(listing.subcategories)
    ? listing.subcategories.filter((slug): slug is string => typeof slug === 'string')
    : []
  const fields = new Set(visitFieldsFor(kinds))
  if (fields.size === 0) return null
  const visit = (
    typeof listing.visit === 'object' && listing.visit !== null ? listing.visit : {}
  ) as Record<string, unknown>

  const all = fields.has('festivalDates')
    ? rows(visit.festivalDates)
        .map((row) => ({
          startsOn: String(row.startsOn ?? ''),
          endsOn: String(row.endsOn ?? ''),
          lineup: text(row.lineup),
          tickets: rows(row.tickets)
            .flatMap((ticket) => {
              const name = text(ticket.name)
              const price = num(ticket.price)
              return name && price !== null && price > 0 ? [{ name, price }] : []
            })
            .sort((a, b) => a.price - b.price),
        }))
        .filter((row) => ISO_DAY.test(row.startsOn) && ISO_DAY.test(row.endsOn))
        .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
    : []
  const coming = all.filter((row) => row.endsOn >= today)
  const shown = coming.length > 0 ? coming : all.slice(-1)
  const editions = shown.map((row) => ({
    ...row,
    now: row.startsOn <= today && today <= row.endsOn,
  }))

  const byDay = new Map<DayKey, string[]>()
  if (fields.has('departures')) {
    for (const row of rows(visit.departures)) {
      const day = row.day as DayKey
      const time = typeof row.time === 'string' ? row.time : ''
      if (!DAY_ORDER.includes(day) || !/^\d{2}:\d{2}$/.test(time)) continue
      byDay.set(day, [...(byDay.get(day) ?? []), time])
    }
  }
  const departures = DAY_ORDER.filter((day) => byDay.has(day)).map((day) => ({
    day,
    times: [...new Set(byDay.get(day))].sort(),
  }))

  const nights = fields.has('eventNights')
    ? rows(visit.eventNights).flatMap((row): VisitView['eventNights'] => {
        const name = text(row.name)
        if (!name) return []
        const day = DAY_ORDER.includes(row.day as DayKey) ? (row.day as DayKey) : null
        const date = typeof row.date === 'string' && ISO_DAY.test(row.date) ? row.date : null
        if (day) return [{ name, day, date: null, details: text(row.details) }]
        if (date && date >= today) return [{ name, day: null, date, details: text(row.details) }]
        return []
      })
    : []
  const eventNights = [
    ...nights
      .filter((n) => n.day)
      .sort((a, b) => DAY_ORDER.indexOf(a.day!) - DAY_ORDER.indexOf(b.day!)),
    ...nights.filter((n) => n.date).sort((a, b) => a.date!.localeCompare(b.date!)),
  ]

  const from = num(visit.seasonFrom)
  const to = num(visit.seasonTo)
  const view: VisitView = {
    editions,
    lastEditionOnly: coming.length === 0 && editions.length > 0,
    lineup: fields.has('lineup') ? text(visit.lineup) : null,
    ticketUrl:
      fields.has('ticketUrl') && /^https?:\/\/\S+$/i.test(text(visit.ticketUrl) ?? '')
        ? text(visit.ticketUrl)
        : null,
    meetingPoint: fields.has('meetingPoint') ? text(visit.meetingPoint) : null,
    departures,
    durationHours: fields.has('durationHours') ? num(visit.durationHours) : null,
    maxGroupSize: fields.has('maxGroupSize') ? num(visit.maxGroupSize) : null,
    languages: fields.has('languages')
      ? TOUR_LANGUAGES.filter(
          (code) => Array.isArray(visit.languages) && visit.languages.includes(code),
        )
      : [],
    included: fields.has('included') ? text(visit.included) : null,
    season:
      fields.has('season') && from && to && from >= 1 && to >= 1 && from <= 12 && to <= 12
        ? { from, to }
        : null,
    eventNights,
    serviceType: fields.has('serviceType') ? text(visit.serviceType) : null,
    areaServed: fields.has('areaServed')
      ? GOVERNORATES.map((g) => g.slug).filter(
          (slug) => Array.isArray(visit.areaServed) && visit.areaServed.includes(slug),
        )
      : [],
    activityTypes: fields.has('activityTypes')
      ? ACTIVITY_TYPE_SLUGS.filter(
          (slug) => Array.isArray(visit.activityTypes) && visit.activityTypes.includes(slug),
        )
      : [],
    activityOffers: fields.has('activityOffers')
      ? rows(visit.activityOffers).flatMap((row): VisitView['activityOffers'] => {
          const name = text(row.name)
          const price = num(row.price)
          if (!name || price === null || price <= 0) return []
          const child = num(row.childPrice)
          const type = typeof row.activityType === 'string' ? row.activityType : ''
          const level = typeof row.level === 'string' ? row.level : ''
          return [
            {
              name,
              activityType: ACTIVITY_TYPE_SLUGS.includes(type) ? type : null,
              durationHours: num(row.durationHours),
              minAge: num(row.minAge),
              level: ACTIVITY_LEVEL_SLUGS.includes(level) ? level : null,
              price,
              childPrice: child !== null && child > 0 ? child : null,
            },
          ]
        })
      : [],
  }
  const empty =
    view.activityTypes.length === 0 &&
    view.activityOffers.length === 0 &&
    view.editions.length === 0 &&
    !view.lineup &&
    !view.ticketUrl &&
    !view.meetingPoint &&
    view.departures.length === 0 &&
    view.durationHours === null &&
    view.maxGroupSize === null &&
    view.languages.length === 0 &&
    !view.included &&
    !view.season &&
    view.eventNights.length === 0 &&
    !view.serviceType &&
    view.areaServed.length === 0
  return empty ? null : view
}
