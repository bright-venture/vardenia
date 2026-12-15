import { TOUR_LANGUAGES, visitFieldsFor } from '@vardenia/core/attributes'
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
  editions: { startsOn: string; endsOn: string; now: boolean }[]
  lastEditionOnly: boolean
  lineup: string | null
  ticketUrl: string | null
  meetingPoint: string | null
  departures: { day: DayKey; times: string[] }[]
  durationHours: number | null
  maxGroupSize: number | null
  minAge: number | null
  languages: string[]
  included: string | null
  season: { from: number; to: number } | null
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
        .map((row) => ({ startsOn: String(row.startsOn ?? ''), endsOn: String(row.endsOn ?? '') }))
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
    minAge: fields.has('minAge') ? num(visit.minAge) : null,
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
  }
  const empty =
    view.editions.length === 0 &&
    !view.lineup &&
    !view.ticketUrl &&
    !view.meetingPoint &&
    view.departures.length === 0 &&
    view.durationHours === null &&
    view.maxGroupSize === null &&
    view.minAge === null &&
    view.languages.length === 0 &&
    !view.included &&
    !view.season
  return empty ? null : view
}
