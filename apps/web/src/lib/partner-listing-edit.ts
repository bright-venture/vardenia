import type { PartnerEditableField } from '@vardenia/core/partner-fields'
import { CONTACT_FIELDS, type ContactField } from '@vardenia/core/contact'
import {
  DEFAULT_WEEKEND_NIGHTS,
  STAY_FEATURES,
  weekendNightsValue,
  type StayFeature,
  type StayPackageUnit,
} from '@vardenia/core/stay'
import type { SeatingSetting } from '@vardenia/core/seating'
import {
  EVENT_TYPES,
  MAX_NIGHTLIFE_EXTRAS,
  MAX_NIGHTLIFE_PACKAGES,
  MAX_TABLE_TYPES,
  NIGHTLIFE_EXTRA_UNITS,
  NIGHTLIFE_PRICE_UNITS,
} from '@vardenia/core/nightlife'
import { SERVICE_TIME_FIELDS, type VisitField } from '@vardenia/core/attributes'
import type { DurationMode, LastBookingMinutes } from '@vardenia/core/restaurant-booking'
import type { DayKey, OpeningHour } from './hours'
import { richText } from './rich-text'

/**
 * The partner dashboard's "Listing details" form, as pure functions (Task 12a,
 * 21 November 2026).
 *
 * The form keeps strings (what the inputs hold); this turns them into the
 * body of `PATCH /api/businesses/:id`. The body carries only the top-level
 * fields that changed, each built from an explicit list of keys - never a
 * spread of the stored document - so it can only ever name fields on core
 * PARTNER_EDITABLE_FIELDS and sub-keys the listing has. The guard
 * (hooks/guardPartnerListingWrite) refuses anything else with a 400; the test
 * beside this file runs every body through that same check.
 *
 * Client-safe: imports core by file, never the package entry
 * (lib/client-imports.test.ts).
 */

export interface ListingKinds {
  /** Facilities, popular facilities, highlights (core canHaveRoomTypes). */
  hotel: boolean
  /** Stay prices, packages, features (core isWholePropertyStay). */
  getaway: boolean
  /** Seating areas (core canHaveSeatingAreas). */
  seating: boolean
  /** Table types, packages, extras and house rules (core isNightlifeListing), 17 December 2026. */
  nightlife?: boolean
  /**
   * Its kind of place can take bookings (core canTakeBookings), 15 December
   * 2026. A cafe, gym or mall cannot, so the form leaves out what only a
   * booking shows (payment methods sit beside the Book button). Missing counts
   * as bookable.
   */
  canBook?: boolean
  /**
   * The amenity slugs to offer (core amenitiesFor), 15 December 2026. Missing
   * offers them all.
   */
  amenities?: readonly string[]
  /** The guest price kinds it may state (core guestPricesFor); missing or empty states none. */
  guestPrices?: readonly string[]
  /** It may say its entry is free (core canBeFreeEntry). */
  freeEntry?: boolean
  /** The visit details it may state (core visitFieldsFor); missing states none. */
  visit?: readonly VisitField[]
  /** Only a festival (core runsOnDates): dates, not weekly hours. */
  runsOnDates?: boolean
}

/**
 * Whether the partner edits the weekly opening hours (15 December 2026):
 * restaurants, and every place that is not a stay (cafes, pools, gyms, malls,
 * historic sites, festivals, tours, services). A hotel or guest house has
 * check-in times instead, so its hours stay with the team.
 */
export function editsOpeningHours(kinds: ListingKinds): boolean {
  if (kinds.runsOnDates) return false
  return kinds.seating || (!kinds.hotel && !kinds.getaway)
}

export interface PackageRow {
  /** React's key only. Never sent. */
  key: string
  /** Payload's row id: kept so bookings that name the package still find it. */
  id: string | null
  label: string
  description: string
  price: string
  unit: StayPackageUnit
  active: boolean
  /** Rules (10 December 2026); '' means no rule. */
  nights: string
  /** '' or '0' (Sunday) to '6' (Saturday). */
  arrivalDay: string
  availableFrom: string
  availableTo: string
}

/** A season as the form holds it (10 December 2026). */
export interface SeasonRow {
  /** React's key only. Never sent. */
  key: string
  id: string | null
  label: string
  /** YYYY-MM-DD, from a date input. */
  startsOn: string
  endsOn: string
  nightlyPrice: string
  weekendPrice: string
}

/** Nightlife setup rows as the form holds them: numbers are text, ids ride along. */
export interface TableTypeRow {
  key: string
  id: string | null
  name: string
  note: string
  minSeats: string
  maxSeats: string
}

export interface NightPackageRow {
  key: string
  id: string | null
  name: string
  description: string
  drinks: string
  /** US dollars, as typed. */
  price: string
  unit: (typeof NIGHTLIFE_PRICE_UNITS)[number]
  minGuests: string
  maxGuests: string
  /** Event night ids it is offered on; empty is every night. */
  nights: string[]
  /** Table type ids it is offered on; empty is every table type. */
  tableTypes: string[]
  active: boolean
}

export interface NightExtraRow {
  key: string
  id: string | null
  name: string
  price: string
  unit: (typeof NIGHTLIFE_EXTRA_UNITS)[number]
  active: boolean
}

export interface NightlifeDraft {
  tableTypes: TableTypeRow[]
  smokingSection: boolean
  packages: NightPackageRow[]
  extras: NightExtraRow[]
  rules: { minAge: string; dressCode: string; holdMinutes: string }
}

export interface SeatingRow {
  /** React's key only. Never sent. */
  key: string
  /** Payload's row id: kept so the row, and its other languages, stay the same row. */
  id: string | null
  setting: SeatingSetting
  smoking: boolean
  tables: string
  label: string
}

/** An opening-hours row as the form holds it: Payload's row id rides along. */
export type OpeningHourRow = OpeningHour & { id?: string | null }

/** An owner's booking settings (core PARTNER_EDITABLE_BOOKING_KEYS): all three at a restaurant, the notice alone at a hotel or guest house (Task 12b). */
export interface BookingDraft {
  enabled: boolean
  /** Whole hours, 0 to 72; null when empty. */
  cancellationNoticeHours: number | null
  durationMode: DurationMode
  /** How long before closing the last booking may start. */
  lastBookingMinutes: LastBookingMinutes
  /** Minutes before the start a guest may still ask, 0 to 1440; null when empty. */
  leadTimeMinutes: number | null
  /** Restaurants: the smallest and largest group a guest may ask for, 1 to 100. */
  minPartySize: number | null
  maxPartySize: number | null
  /** Days ahead the calendar is open, 1 to 730 (all three services). */
  maxAdvanceDays: number | null
  /** Hotels and guest houses: 24-hour "HH:MM"; empty means 15:00 / 11:00. */
  checkInTime: string
  checkOutTime: string
  /**
   * A guest house's longest stay in nights, 1 to 365 (10 December 2026),
   * stored as booking.maxDurationMinutes; empty for the default (30 nights).
   */
  maxNights: string
}

/**
 * The menu file as the form shows it (Task 11). Only `id` is ever sent;
 * the rest is what the owner sees: a link to the file and its name.
 */
export interface MenuDraft {
  id: number
  url: string
  name: string
  mimeType: string
}

export interface StayDraft {
  nightlyPrice: string
  includedGuests: string
  maxGuests: string
  extraGuestFee: string
  childrenCountAsGuests: boolean
  minNights: string
  /** Weekend price, cleaning fee, cleaning nights, seasons (10 December 2026). */
  weekendPrice: string
  /** The weekend nights the owner ticked, 0 Sunday to 6 Saturday (14 December 2026). */
  weekendNights: number[]
  cleaningFee: string
  /** '0', '1' or '2'. */
  cleaningNights: string
  seasons: SeasonRow[]
  packages: PackageRow[]
}

/** The Businesses `payments` group: how a guest can pay the venue. */
export const PAYMENT_METHODS = ['cash', 'card', 'whish', 'omt'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export interface ListingDraft {
  tagline: string
  /** Plain text, one paragraph per line. */
  description: string
  contact: Record<ContactField, string>
  address: string
  mapUrl: string
  /** The Google place picked in the search box ('' when none). */
  googlePlaceId: string
  /** The website's region and town (core website-location), from the place or typed. */
  region: string
  town: string
  townAr: string
  /** Listing amenities (core AMENITIES), every kind of place. */
  amenities: string[]
  payments: Record<PaymentMethod, boolean>
  facilities: string[]
  popularFacilities: string[]
  propertyHighlights: string[]
  stay: StayDraft
  features: Record<StayFeature, boolean>
  seatingAreas: SeatingRow[]
  /** Nightlife only (17 December 2026): what the venue sells at its tables. */
  nightlife: NightlifeDraft
  /** Restaurants only (Task 6): the days and sessions they are open. */
  openingHours: OpeningHourRow[]
  /** Restaurants only (Task 6): the three booking settings an owner may change. */
  booking: BookingDraft
  /** Restaurants only (Task 11): the menu, a PDF or a photo of the owner's own upload. */
  menu: MenuDraft | null
  /** What a visitor pays, in US dollars (15 December 2026), one row per kind of price. */
  guestPrices: GuestPriceRow[]
  /** Historic sites and festivals: entry is free. */
  freeEntry: boolean
  /** Visit details (15 December 2026); only the fields core visitFieldsFor names are sent. */
  visit: VisitDraft
}

export interface DateRangeRow {
  key: string
  id: string | null
  /** YYYY-MM-DD. */
  startsOn: string
  endsOn: string
  /** This edition's own line-up; blank uses the listing's. */
  lineup: string
  /** This edition's kinds of ticket (15 December 2026), for information only. */
  tickets: TicketRow[]
}

export interface TicketRow {
  key: string
  id: string | null
  /** General admission, VIP, Full pass... */
  name: string
  /** US dollars, as typed. */
  price: string
}

/** At most this many kinds of ticket per festival edition. */
export const MAX_EDITION_TICKETS = 10

/** One line of an activity's price list (16 December 2026). */
export interface ActivityOfferRow {
  key: string
  id: string | null
  /** Discovery dive, Tandem jump... */
  name: string
  /** One of the listing's ticked kinds of activity, or ''. */
  activityType: string
  /** Hours, as typed. */
  durationHours: string
  minAge: string
  /** 'beginners', 'experienced' or ''. */
  level: string
  /** US dollars per person, as typed. */
  price: string
  childPrice: string
}

export interface EventNightRow {
  key: string
  id: string | null
  name: string
  /** Kind of night (core EVENT_TYPES), or ''. */
  type?: string
  /** HH:MM, or ''. */
  startTime?: string
  /** Bookings closed for this night. */
  closed?: boolean
  /** A weekly night, or '' for one on a date. */
  day: DayKey | ''
  /** YYYY-MM-DD, or '' for a weekly night. */
  date: string
  details: string
}

export interface DepartureRow {
  key: string
  id: string | null
  day: DayKey
  /** HH:MM, 24-hour. */
  time: string
}

export interface VisitDraft {
  festivalDates: DateRangeRow[]
  lineup: string
  ticketUrl: string
  meetingPoint: string
  departures: DepartureRow[]
  durationHours: string
  maxGroupSize: string
  languages: string[]
  included: string
  /** '1' to '12', '' when not set. */
  seasonFrom: string
  seasonTo: string
  eventNights: EventNightRow[]
  /** 24-hour "HH:MM", '' when not set. */
  kitchenClosesAt: string
  barClosesAt: string
  serviceType: string
  /** Governorate slugs. */
  areaServed: string[]
  /** Activities: the kinds ticked (core ACTIVITY_TYPES slugs). */
  activityTypes: string[]
  /** Activities: the price list. */
  activityOffers: ActivityOfferRow[]
}

export function emptyVisit(): VisitDraft {
  return {
    festivalDates: [],
    lineup: '',
    ticketUrl: '',
    meetingPoint: '',
    departures: [],
    durationHours: '',
    maxGroupSize: '',
    languages: [],
    included: '',
    seasonFrom: '',
    seasonTo: '',
    eventNights: [],
    kitchenClosesAt: '',
    barClosesAt: '',
    serviceType: '',
    areaServed: [],
    activityTypes: [],
    activityOffers: [],
  }
}

export interface GuestPriceRow {
  /** React key; never sent. */
  key: string
  /** Payload's row id once saved. */
  id: string | null
  /** core GUEST_PRICE_KINDS slug. */
  kind: string
  /** As typed; blank is no price. */
  price: string
}

export function emptyDraft(): ListingDraft {
  return {
    tagline: '',
    description: '',
    contact: Object.fromEntries(CONTACT_FIELDS.map((field) => [field, ''])) as Record<
      ContactField,
      string
    >,
    address: '',
    mapUrl: '',
    googlePlaceId: '',
    region: '',
    town: '',
    townAr: '',
    amenities: [],
    payments: { cash: false, card: false, whish: false, omt: false },
    facilities: [],
    popularFacilities: [],
    propertyHighlights: [],
    stay: {
      nightlyPrice: '',
      includedGuests: '',
      maxGuests: '',
      extraGuestFee: '',
      childrenCountAsGuests: true,
      minNights: '',
      weekendPrice: '',
      weekendNights: [...DEFAULT_WEEKEND_NIGHTS],
      cleaningFee: '',
      cleaningNights: '0',
      seasons: [],
      packages: [],
    },
    features: Object.fromEntries(STAY_FEATURES.map((feature) => [feature, false])) as Record<
      StayFeature,
      boolean
    >,
    seatingAreas: [],
    nightlife: {
      tableTypes: [],
      smokingSection: false,
      packages: [],
      extras: [],
      rules: { minAge: '', dressCode: '', holdMinutes: '' },
    },
    openingHours: [],
    booking: {
      enabled: false,
      cancellationNoticeHours: null,
      durationMode: '2h',
      lastBookingMinutes: 60,
      leadTimeMinutes: 60,
      minPartySize: 1,
      maxPartySize: 20,
      maxAdvanceDays: 365,
      checkInTime: '',
      checkOutTime: '',
      maxNights: '',
    },
    menu: null,
    guestPrices: [],
    freeEntry: false,
    visit: emptyVisit(),
  }
}

/* ------------------------------------------------------------------------ */
/* Description: plain paragraphs only                                        */
/* ------------------------------------------------------------------------ */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * The description's paragraphs, or null when it holds anything a plain
 * textarea would lose: headings, lists, quotes, links, uploads, bold or
 * italic text. A description the team formatted is then shown read-only and
 * never sent, rather than silently flattened. Empty or missing is `[]`.
 */
export function descriptionParagraphs(value: unknown): string[] | null {
  if (value === null || value === undefined) return []
  if (!isRecord(value) || !isRecord(value.root)) return null
  const children = value.root.children
  if (children === undefined) return []
  if (!Array.isArray(children)) return null
  const out: string[] = []
  for (const paragraph of children) {
    if (!isRecord(paragraph) || paragraph.type !== 'paragraph') return null
    // Alignment and indentation are formatting too.
    if (paragraph.format || paragraph.indent) return null
    const inline = paragraph.children ?? []
    if (!Array.isArray(inline)) return null
    let text = ''
    for (const node of inline) {
      if (!isRecord(node)) return null
      if (node.type === 'linebreak') text += '\n'
      else if (
        node.type === 'text' &&
        typeof node.text === 'string' &&
        !node.format &&
        !node.style
      ) {
        text += node.text
      } else return null
    }
    out.push(text)
  }
  return out
}

/** The description as the textarea shows it: one paragraph per line. */
export function descriptionText(value: unknown): string {
  return (descriptionParagraphs(value) ?? []).join('\n')
}

const lines = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

/**
 * Plain text to the Lexical document the description field stores: each
 * non-empty line a paragraph (lib/rich-text), in the page's direction so an
 * Arabic description reads right to left in the admin too. Null when empty.
 */
export function textToDescription(text: string, dir: 'ltr' | 'rtl'): unknown {
  const paragraphs = lines(text)
  if (paragraphs.length === 0) return null
  const doc = richText(paragraphs)
  return {
    root: {
      ...doc.root,
      direction: dir,
      children: doc.root.children.map((p) => ({ ...p, direction: dir })),
    },
  }
}

/* ------------------------------------------------------------------------ */
/* The PATCH body                                                            */
/* ------------------------------------------------------------------------ */

/** A local problem the server never sees: a number the form could not read. */
/** `unticked`: a price list line whose kind of activity is no longer ticked. */
export type DraftProblem = 'number' | 'time' | 'order' | 'date' | 'url' | 'required' | 'unticked'

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

const text = (value: string): string | null => {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/**
 * The cancellation notice as sent: whole hours, 0 to 72, like the field's own
 * check, or null. Anything else is reported and nothing is sent.
 */
function noticeAt(hours: number | null, problems: Record<string, DraftProblem>): number | null {
  if (hours !== null && !(Number.isInteger(hours) && hours >= 0 && hours <= 72)) {
    problems['booking.cancellationNoticeHours'] = 'number'
  }
  return hours
}

/** The lead time as sent: whole minutes, 0 to 1440. Empty or anything else is reported. */
function leadAt(minutes: number | null, problems: Record<string, DraftProblem>): number | null {
  if (minutes === null || !(Number.isInteger(minutes) && minutes >= 0 && minutes <= 1440)) {
    problems['booking.leadTimeMinutes'] = 'number'
    return null
  }
  return minutes
}

/** A required whole number in a range (group sizes, days ahead); anything else is reported. */
function wholeAt(
  value: number | null,
  path: string,
  min: number,
  max: number,
  problems: Record<string, DraftProblem>,
): number | null {
  if (value === null || !(Number.isInteger(value) && value >= min && value <= max)) {
    problems[path] = 'number'
    return null
  }
  return value
}

/**
 * The longest stay in minutes (10 December 2026): null when empty, else whole
 * nights from 1 to 365 and not fewer than the minimum nights.
 */
function longestStayAt(d: ListingDraft, problems: Record<string, DraftProblem>): number | null {
  const raw = d.booking.maxNights.trim()
  if (raw === '') return null
  const nights = Number(raw)
  const min = Number(d.stay.minNights.trim() || '1')
  if (
    !Number.isInteger(nights) ||
    nights < 1 ||
    nights > 365 ||
    (Number.isFinite(min) && nights < min)
  ) {
    problems['booking.maxNights'] = 'number'
    return null
  }
  return nights * 1440
}

/** The two group sizes, the smallest never above the largest. */
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/

/**
 * Check-in and check-out (10 December 2026): empty is null (the 15:00 and
 * 11:00 defaults), otherwise a 24-hour time. Check-out later than check-in is
 * a problem on check-out, as the guard refuses it: back-to-back stays would
 * overlap.
 */
function checkTimesAt(booking: BookingDraft, problems: Record<string, DraftProblem>) {
  const read = (value: string, key: string): string | null => {
    const trimmed = value.trim()
    if (trimmed === '') return null
    if (!CLOCK.test(trimmed)) problems[key] = 'time'
    return trimmed
  }
  const checkInTime = read(booking.checkInTime, 'booking.checkInTime')
  const checkOutTime = read(booking.checkOutTime, 'booking.checkOutTime')
  if (
    !problems['booking.checkInTime'] &&
    !problems['booking.checkOutTime'] &&
    (checkOutTime ?? '11:00') > (checkInTime ?? '15:00')
  ) {
    problems['booking.checkOutTime'] = 'order'
  }
  return { checkInTime, checkOutTime }
}

function partyAt(booking: BookingDraft, problems: Record<string, DraftProblem>) {
  const low = wholeAt(booking.minPartySize, 'booking.minPartySize', 1, 100, problems)
  const high = wholeAt(booking.maxPartySize, 'booking.maxPartySize', 1, 100, problems)
  if (low !== null && high !== null && low > high) problems['booking.minPartySize'] = 'number'
  return { minPartySize: low, maxPartySize: high }
}

/** Blank is null; anything that is not a finite number is reported. */
function numberAt(value: string, path: string, problems: Record<string, DraftProblem>) {
  const trimmed = value.trim()
  if (trimmed === '') return null
  const n = Number(trimmed)
  if (!Number.isFinite(n) || !/^-?\d+(\.\d+)?$/.test(trimmed)) {
    problems[path] = 'number'
    return null
  }
  return n
}

const sorted = (values: string[]) => [...values].sort()

interface Built {
  /** What is sent. */
  value: unknown
  /** What is compared, when it differs from what is sent (order-free lists). */
  compare?: unknown
}

type Builders = Partial<Record<PartnerEditableField, (draft: ListingDraft) => Built>>

function builders(
  kinds: ListingKinds,
  options: PatchOptions,
  problems: Record<string, DraftProblem>,
): Builders {
  const out: Builders = {
    tagline: (d) => ({ value: text(d.tagline) }),
    contact: (d) => ({
      value: Object.fromEntries(CONTACT_FIELDS.map((field) => [field, text(d.contact[field])])),
    }),
    address: (d) => ({ value: text(d.address) }),
    mapUrl: (d) => ({ value: text(d.mapUrl) }),
    googlePlaceId: (d) => ({ value: text(d.googlePlaceId) }),
    region: (d) => ({ value: text(d.region) }),
    town: (d) => ({ value: text(d.town) }),
    townAr: (d) => ({ value: text(d.townAr) }),
    amenities: (d) => ({ value: [...d.amenities], compare: sorted(d.amenities) }),
    payments: (d) => ({
      value: Object.fromEntries(PAYMENT_METHODS.map((method) => [method, d.payments[method]])),
    }),
  }
  if (kinds.guestPrices && kinds.guestPrices.length > 0) {
    const allowed = kinds.guestPrices
    out.guestPrices = (d) => ({
      // A row with no price is left out rather than refused: an empty box
      // means the partner has nothing to say for that kind of price.
      value: d.guestPrices
        .filter((row) => allowed.includes(row.kind) && row.price.trim() !== '')
        .map((row, index) => {
          const price = numberAt(row.price, `guestPrices.${index}.price`, problems)
          if (price !== null && price <= 0) problems[`guestPrices.${index}.price`] = 'number'
          return { ...(row.id ? { id: row.id } : {}), kind: row.kind, price }
        }),
    })
  }
  if (kinds.freeEntry) out.freeEntry = (d) => ({ value: d.freeEntry })
  if (kinds.visit && kinds.visit.length > 0) {
    const has = new Set(kinds.visit)
    out.visit = (d) => {
      const v = d.visit
      const value: Record<string, unknown> = {}
      const num = (field: 'durationHours' | 'maxGroupSize', low: number, high: number) => {
        const n = numberAt(v[field], `visit.${field}`, problems)
        if (n !== null && (n < low || n > high)) problems[`visit.${field}`] = 'number'
        value[field] = n
      }
      if (has.has('festivalDates')) {
        value.festivalDates = v.festivalDates.map((row, index) => {
          const from = row.startsOn.trim()
          const to = row.endsOn.trim()
          if (!ISO_DAY.test(from)) problems[`visit.festivalDates.${index}.startsOn`] = 'date'
          if (!ISO_DAY.test(to) || (ISO_DAY.test(from) && to < from)) {
            problems[`visit.festivalDates.${index}.endsOn`] = 'date'
          }
          // A ticket row left wholly blank is dropped; a half-filled one is
          // refused (a name needs a price, a price needs a name).
          const tickets = row.tickets.flatMap((ticket, t) => {
            const name = ticket.name.trim()
            const at = `visit.festivalDates.${index}.tickets.${t}`
            if (!name && !ticket.price.trim()) return []
            const price = numberAt(ticket.price, `${at}.price`, problems)
            if (!name) problems[`${at}.name`] = 'required'
            if (price === null || price <= 0) problems[`${at}.price`] = 'number'
            return [{ ...(ticket.id ? { id: ticket.id } : {}), name, price }]
          })
          return {
            ...(row.id ? { id: row.id } : {}),
            startsOn: from,
            endsOn: to,
            lineup: text(row.lineup),
            tickets,
          }
        })
      }
      if (has.has('lineup')) value.lineup = text(v.lineup)
      if (has.has('ticketUrl')) {
        const link = text(v.ticketUrl)
        if (link && !/^https?:\/\/\S+$/i.test(link)) problems['visit.ticketUrl'] = 'url'
        value.ticketUrl = link
      }
      if (has.has('meetingPoint')) value.meetingPoint = text(v.meetingPoint)
      if (has.has('departures')) {
        value.departures = v.departures.map((row, index) => {
          const time = row.time.trim()
          if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
            problems[`visit.departures.${index}.time`] = 'time'
          }
          return { ...(row.id ? { id: row.id } : {}), day: row.day, time }
        })
      }
      if (has.has('durationHours')) num('durationHours', 0.5, 240)
      if (has.has('maxGroupSize')) num('maxGroupSize', 1, 500)
      if (has.has('languages')) value.languages = [...v.languages]
      if (has.has('included')) value.included = text(v.included)
      if (has.has('eventNights')) {
        value.eventNights = v.eventNights.map((row, index) => {
          const name = row.name.trim()
          const date = row.date.trim()
          if (!name) problems[`visit.eventNights.${index}.name`] = 'required'
          if (row.day ? date !== '' : !ISO_DAY.test(date)) {
            problems[`visit.eventNights.${index}.date`] = 'date'
          }
          const startTime = (row.startTime ?? '').trim()
          if (startTime !== '' && !CLOCK.test(startTime)) {
            problems[`visit.eventNights.${index}.startTime`] = 'time'
          }
          return {
            ...(row.id ? { id: row.id } : {}),
            name,
            day: row.day || null,
            date: row.day ? null : date,
            details: text(row.details),
            // Always sent, cleared ones too: a saved row keeps any value left
            // out, so a night closed once could not be opened (22 December 2026).
            type:
              row.type && (EVENT_TYPES as readonly string[]).includes(row.type) ? row.type : null,
            startTime: startTime || null,
            closed: row.closed === true,
          }
        })
      }
      for (const field of SERVICE_TIME_FIELDS) {
        if (!has.has(field)) continue
        const time = v[field].trim()
        if (time !== '' && !CLOCK.test(time)) problems[`visit.${field}`] = 'time'
        value[field] = time || null
      }
      if (has.has('serviceType')) value.serviceType = text(v.serviceType)
      if (has.has('areaServed')) value.areaServed = [...v.areaServed]
      if (has.has('activityTypes')) value.activityTypes = [...v.activityTypes]
      if (has.has('activityOffers')) {
        // A line left wholly blank is dropped; a filled one needs a name and
        // a price. A line whose kind was unticked is refused (16 December
        // 2026): the partner ticks it again or removes the line, so the page
        // never prices something the tags say is not offered.
        const ticked = new Set(has.has('activityTypes') ? v.activityTypes : [])
        value.activityOffers = v.activityOffers.flatMap((row, index) => {
          const at = `visit.activityOffers.${index}`
          const name = row.name.trim()
          const typed = [row.durationHours, row.minAge, row.price, row.childPrice].some(
            (field) => field.trim() !== '',
          )
          if (!name && !typed) return []
          if (!name) problems[`${at}.name`] = 'required'
          if (row.activityType && !ticked.has(row.activityType)) {
            problems[`${at}.activityType`] = 'unticked'
          }
          const price = numberAt(row.price, `${at}.price`, problems)
          if (price === null || price <= 0) problems[`${at}.price`] = 'number'
          const childPrice = numberAt(row.childPrice, `${at}.childPrice`, problems)
          if (childPrice !== null && childPrice <= 0) problems[`${at}.childPrice`] = 'number'
          const durationHours = numberAt(row.durationHours, `${at}.durationHours`, problems)
          if (durationHours !== null && (durationHours < 0.25 || durationHours > 240)) {
            problems[`${at}.durationHours`] = 'number'
          }
          const minAge = numberAt(row.minAge, `${at}.minAge`, problems)
          if (minAge !== null && (minAge < 0 || minAge > 99 || !Number.isInteger(minAge))) {
            problems[`${at}.minAge`] = 'number'
          }
          return [
            {
              ...(row.id ? { id: row.id } : {}),
              name,
              activityType: ticked.has(row.activityType) ? row.activityType : null,
              durationHours,
              minAge,
              level: row.level === 'beginners' || row.level === 'experienced' ? row.level : null,
              price,
              childPrice,
            },
          ]
        })
      }
      if (has.has('season')) {
        value.seasonFrom = v.seasonFrom ? Number(v.seasonFrom) : null
        value.seasonTo = v.seasonTo ? Number(v.seasonTo) : null
      }
      return { value }
    }
  }
  if (options.descriptionEditable) {
    out.description = (d) => ({
      value: textToDescription(d.description, options.dir),
      compare: lines(d.description),
    })
  }
  if (kinds.hotel) {
    out.facilities = (d) => ({ value: [...d.facilities], compare: sorted(d.facilities) })
    out.popularFacilities = (d) => ({
      value: [...d.popularFacilities],
      compare: sorted(d.popularFacilities),
    })
    out.propertyHighlights = (d) => ({
      value: [...d.propertyHighlights],
      compare: sorted(d.propertyHighlights),
    })
  }
  if (kinds.getaway) {
    out.stay = (d) => ({
      value: {
        nightlyPrice: numberAt(d.stay.nightlyPrice, 'stay.nightlyPrice', problems),
        includedGuests: numberAt(d.stay.includedGuests, 'stay.includedGuests', problems),
        maxGuests: numberAt(d.stay.maxGuests, 'stay.maxGuests', problems),
        extraGuestFee: numberAt(d.stay.extraGuestFee, 'stay.extraGuestFee', problems),
        childrenCountAsGuests: d.stay.childrenCountAsGuests,
        minNights: numberAt(d.stay.minNights, 'stay.minNights', problems),
        weekendPrice: numberAt(d.stay.weekendPrice, 'stay.weekendPrice', problems),
        weekendNights: weekendNightsValue(d.stay.weekendNights),
        cleaningFee: numberAt(d.stay.cleaningFee, 'stay.cleaningFee', problems),
        cleaningNights: numberAt(d.stay.cleaningNights, 'stay.cleaningNights', problems) ?? 0,
        seasons: d.stay.seasons.map((row, index) => ({
          ...(row.id ? { id: row.id } : {}),
          label: text(row.label),
          startsOn: row.startsOn.trim(),
          endsOn: row.endsOn.trim(),
          nightlyPrice: numberAt(row.nightlyPrice, `stay.seasons.${index}.nightlyPrice`, problems),
          weekendPrice: numberAt(row.weekendPrice, `stay.seasons.${index}.weekendPrice`, problems),
        })),
        packages: d.stay.packages.map((row, index) => ({
          ...(row.id ? { id: row.id } : {}),
          label: row.label.trim(),
          description: text(row.description),
          price: numberAt(row.price, `stay.packages.${index}.price`, problems),
          unit: row.unit,
          active: row.active,
          nights: numberAt(row.nights, `stay.packages.${index}.nights`, problems),
          arrivalDay: row.arrivalDay === '' ? null : Number(row.arrivalDay),
          availableFrom: row.availableFrom.trim() || null,
          availableTo: row.availableTo.trim() || null,
        })),
      },
    })
    out.features = (d) => ({
      value: Object.fromEntries(STAY_FEATURES.map((feature) => [feature, d.features[feature]])),
    })
  }
  if (kinds.seating) {
    out.seatingAreas = (d) => ({
      value: d.seatingAreas.map((row, index) => ({
        ...(row.id ? { id: row.id } : {}),
        setting: row.setting,
        smoking: row.smoking,
        tables: numberAt(row.tables, `seatingAreas.${index}.tables`, problems),
        label: text(row.label),
      })),
    })
  }
  if (kinds.nightlife) {
    out.nightlife = (d) => {
      const n = d.nightlife
      const nightIds = new Set(d.visit.eventNights.map((row) => row.id).filter(Boolean))
      const tableIds = new Set(n.tableTypes.map((row) => row.id).filter(Boolean))
      const money = (value: string, path: string) => {
        const price = numberAt(value, path, problems)
        if (price === null && !problems[path]) problems[path] = 'number'
        else if (price !== null && (price < 0 || price > 100000)) problems[path] = 'number'
        return price
      }
      const whole = (value: string, path: string, min: number, max: number) => {
        const raw = value.trim()
        if (raw === '') return null
        const number = Number(raw)
        if (!Number.isInteger(number) || number < min || number > max) {
          problems[path] = 'number'
          return null
        }
        return number
      }
      const range = (low: number | null, high: number | null, path: string) => {
        if (low !== null && high !== null && low > high) problems[path] = 'order'
      }
      if (n.tableTypes.length > MAX_TABLE_TYPES) problems['nightlife.tableTypes'] = 'number'
      if (n.packages.length > MAX_NIGHTLIFE_PACKAGES) problems['nightlife.packages'] = 'number'
      if (n.extras.length > MAX_NIGHTLIFE_EXTRAS) problems['nightlife.extras'] = 'number'
      return {
        value: {
          tableTypes: n.tableTypes.map((row, i) => {
            const base = `nightlife.tableTypes.${i}`
            if (!row.name.trim()) problems[`${base}.name`] = 'required'
            const minSeats = whole(row.minSeats, `${base}.minSeats`, 1, 500)
            const maxSeats = whole(row.maxSeats, `${base}.maxSeats`, 1, 500)
            range(minSeats, maxSeats, `${base}.maxSeats`)
            return {
              ...(row.id ? { id: row.id } : {}),
              name: row.name.trim(),
              note: text(row.note),
              minSeats,
              maxSeats,
            }
          }),
          smokingSection: n.smokingSection,
          packages: n.packages.map((row, i) => {
            const base = `nightlife.packages.${i}`
            if (!row.name.trim()) problems[`${base}.name`] = 'required'
            const minGuests = whole(row.minGuests, `${base}.minGuests`, 1, 500)
            const maxGuests = whole(row.maxGuests, `${base}.maxGuests`, 1, 500)
            range(minGuests, maxGuests, `${base}.maxGuests`)
            return {
              ...(row.id ? { id: row.id } : {}),
              name: row.name.trim(),
              description: text(row.description),
              drinks: text(row.drinks),
              price: money(row.price, `${base}.price`),
              unit: (NIGHTLIFE_PRICE_UNITS as readonly string[]).includes(row.unit)
                ? row.unit
                : 'per-table',
              minGuests,
              maxGuests,
              // Ids of event nights that no longer exist are dropped, unless that
              // would leave none: an empty list means every night, so a package
              // tied only to a removed night stays tied (and unoffered) rather
              // than silently going on sale every night.
              nights: row.nights.filter((id) => nightIds.has(id)).length
                ? row.nights.filter((id) => nightIds.has(id))
                : row.nights,
              // The same rule as the nights: a removed table type's id is dropped
              // unless that would leave none, so the package is never put on sale
              // on every table by a deletion.
              tableTypes: row.tableTypes.filter((id) => tableIds.has(id)).length
                ? row.tableTypes.filter((id) => tableIds.has(id))
                : row.tableTypes,
              active: row.active,
            }
          }),
          extras: n.extras.map((row, i) => {
            const base = `nightlife.extras.${i}`
            if (!row.name.trim()) problems[`${base}.name`] = 'required'
            return {
              ...(row.id ? { id: row.id } : {}),
              name: row.name.trim(),
              price: money(row.price, `${base}.price`),
              unit: (NIGHTLIFE_EXTRA_UNITS as readonly string[]).includes(row.unit)
                ? row.unit
                : 'each',
              active: row.active,
            }
          }),
          rules: {
            minAge: whole(n.rules.minAge, 'nightlife.rules.minAge', 0, 99),
            dressCode: text(n.rules.dressCode),
            holdMinutes: whole(n.rules.holdMinutes, 'nightlife.rules.holdMinutes', 0, 240),
          },
        },
      }
    }
  }
  if (editsOpeningHours(kinds)) {
    out.openingHours = (d) => ({
      value: d.openingHours.map((row) => ({
        ...(row.id ? { id: row.id } : {}),
        day: row.day,
        // A closed-all-day row has no times to send.
        ...(row.closed
          ? { closed: true }
          : { opens: (row.opens ?? '').trim(), closes: (row.closes ?? '').trim(), closed: false }),
      })),
    })
  }
  if (kinds.seating || kinds.nightlife) {
    // The menu goes by media id only; the guard checks it is the owner's own
    // upload (lib/partner-media). Restaurants only.
    if (kinds.seating) out.menu = (d) => ({ value: d.menu?.id ?? null })
    // A nightlife venue takes the restaurant's settings too (18 December 2026).
    out.booking = (d) => ({
      value: {
        // `enabled` is never sent: booking on or off is the admin's switch.
        cancellationNoticeHours: noticeAt(d.booking.cancellationNoticeHours, problems),
        durationMode: d.booking.durationMode,
        lastBookingMinutes: String(d.booking.lastBookingMinutes),
        leadTimeMinutes: leadAt(d.booking.leadTimeMinutes, problems),
        ...partyAt(d.booking, problems),
        maxAdvanceDays: wholeAt(
          d.booking.maxAdvanceDays,
          'booking.maxAdvanceDays',
          1,
          730,
          problems,
        ),
      },
    })
  } else if (kinds.hotel || kinds.getaway) {
    // A hotel or guest house (Task 12b): the cancellation notice only. The
    // guard refuses `enabled` and `durationMode` from these owners.
    out.booking = (d) => ({
      value: {
        ...checkTimesAt(d.booking, problems),
        // Guest houses only: hotels sell rooms, with no longest stay to set here.
        ...(kinds.getaway ? { maxDurationMinutes: longestStayAt(d, problems) } : {}),
        cancellationNoticeHours: noticeAt(d.booking.cancellationNoticeHours, problems),
        leadTimeMinutes: leadAt(d.booking.leadTimeMinutes, problems),
        maxAdvanceDays: wholeAt(
          d.booking.maxAdvanceDays,
          'booking.maxAdvanceDays',
          1,
          730,
          problems,
        ),
      },
    })
  }
  return out
}

export interface PatchOptions {
  descriptionEditable: boolean
  dir: 'ltr' | 'rtl'
  /**
   * Off the default language only: the listing's name to send with every
   * change. `name` is required and localized, so a listing named only in
   * English (a new branch, say) could not be saved from the Arabic page
   * without it (the rule hooks/autoTranslateListing follows too). The page
   * passes this language's name, or the default one when it is empty.
   */
  requiredName?: string | null
}

/**
 * The body for `PATCH /api/businesses/:id`: the allow-listed fields of this
 * kind of listing whose value changed, each whole (a changed contact sends
 * every contact field, so the group is never half-written). `problems` names
 * the numbers the form could not read; when there are any, nothing is sent.
 * `location` is never sent: the server fills it from the map link.
 */
export function buildListingPatch(
  initial: ListingDraft,
  draft: ListingDraft,
  kinds: ListingKinds,
  options: PatchOptions,
): {
  body: Partial<Record<PartnerEditableField, unknown>>
  problems: Record<string, DraftProblem>
} {
  const problems: Record<string, DraftProblem> = {}
  // The saved values are read with a throwaway problem list: a number the
  // form could not read is only the draft's fault.
  const before = builders(kinds, options, {})
  const after = builders(kinds, options, problems)
  const body: Partial<Record<PartnerEditableField, unknown>> = {}
  for (const key of Object.keys(after) as PartnerEditableField[]) {
    const old = before[key]!(initial)
    const now = after[key]!(draft)
    const same =
      JSON.stringify('compare' in old ? old.compare : old.value) ===
      JSON.stringify('compare' in now ? now.compare : now.value)
    if (!same) body[key] = now.value
  }
  if (Object.keys(problems).length > 0) return { body: {}, problems }
  if (Object.keys(body).length === 0) return { body, problems }

  // Required values in other languages (see PatchOptions). Payload fills what
  // the body leaves out from the stored document in the save's own language,
  // with no fallback, then checks `required`: a value missing there fails the
  // save on a field the partner never touched. A package's name is one, so a
  // getaway with packages sends its stay group (names filled per language by
  // lib/partner-listing-read) with every change.
  if (kinds.getaway && draft.stay.packages.length > 0 && body.stay === undefined) {
    body.stay = after.stay!(draft).value
  }
  if (options.requiredName && body.name === undefined) body.name = options.requiredName
  return { body, problems }
}

/** Tick or untick a facility; unticking also drops it from the popular ones. */
export function toggleFacility(
  picks: { facilities: string[]; popularFacilities: string[] },
  slug: string,
): { facilities: string[]; popularFacilities: string[] } {
  if (picks.facilities.includes(slug)) {
    return {
      facilities: picks.facilities.filter((s) => s !== slug),
      popularFacilities: picks.popularFacilities.filter((s) => s !== slug),
    }
  }
  return { facilities: [...picks.facilities, slug], popularFacilities: picks.popularFacilities }
}

/* ------------------------------------------------------------------------ */
/* What a refused save said                                                  */
/* ------------------------------------------------------------------------ */

/**
 * Payload's answer to a refused write, split for the form: field errors
 * (`errors[0].data.errors[{ path, message }]`, from the fields' validators:
 * a phone number, a map link outside Lebanon) by dotted path, to show beside
 * the field; and the first error's message, which for a guard refusal (an
 * unknown key, a field of another kind of listing) is the only thing said.
 * The server's sentences are shown as written, as ClosedDates does.
 */
export function readSaveErrors(json: unknown): {
  fields: Record<string, string>
  message: string | null
} {
  const fields: Record<string, string> = {}
  if (!isRecord(json) || !Array.isArray(json.errors)) return { fields, message: null }
  let message: string | null = null
  for (const error of json.errors) {
    if (!isRecord(error)) continue
    if (message === null && typeof error.message === 'string') message = error.message
    const inner = isRecord(error.data) ? error.data.errors : undefined
    if (!Array.isArray(inner)) continue
    for (const item of inner) {
      if (isRecord(item) && typeof item.path === 'string' && typeof item.message === 'string') {
        fields[item.path] ??= item.message
      }
    }
  }
  return { fields, message }
}

/**
 * After a save, the draft with the row ids Payload gave the new rows (read by
 * position from the saved document), so the next save keeps them the same
 * rows. A row whose position has no id in the answer keeps what it had.
 */
export function adoptRowIds(draft: ListingDraft, doc: unknown): ListingDraft {
  const ids = (value: unknown): (string | null)[] =>
    Array.isArray(value)
      ? value.map((row) => (isRecord(row) && typeof row.id === 'string' ? row.id : null))
      : []
  const saved = isRecord(doc) ? doc : {}
  const packageIds = ids(isRecord(saved.stay) ? saved.stay.packages : undefined)
  const seasonIds = ids(isRecord(saved.stay) ? saved.stay.seasons : undefined)
  const areaIds = ids(saved.seatingAreas)
  const savedNightlife = isRecord(saved.nightlife) ? saved.nightlife : {}
  const tableTypeIds = ids(savedNightlife.tableTypes)
  const nightPackageIds = ids(savedNightlife.packages)
  const nightExtraIds = ids(savedNightlife.extras)
  const visit = isRecord(saved.visit) ? saved.visit : {}
  const dateIds = ids(visit.festivalDates)
  const departureIds = ids(visit.departures)
  const nightIds = ids(visit.eventNights)
  const offerIds = ids(visit.activityOffers)
  // By kind, not by position: blank rows are not sent, so positions shift.
  const priceIds = new Map(
    (Array.isArray(saved.guestPrices) ? saved.guestPrices : [])
      .filter(isRecord)
      .map((row) => [String(row.kind), typeof row.id === 'string' ? row.id : null] as const),
  )
  return {
    ...draft,
    stay: {
      ...draft.stay,
      packages: draft.stay.packages.map((row, i) => ({ ...row, id: packageIds[i] ?? row.id })),
      seasons: draft.stay.seasons.map((row, i) => ({ ...row, id: seasonIds[i] ?? row.id })),
    },
    seatingAreas: draft.seatingAreas.map((row, i) => ({ ...row, id: areaIds[i] ?? row.id })),
    nightlife: {
      ...draft.nightlife,
      tableTypes: draft.nightlife.tableTypes.map((row, i) => ({
        ...row,
        id: tableTypeIds[i] ?? row.id,
      })),
      packages: draft.nightlife.packages.map((row, i) => ({
        ...row,
        id: nightPackageIds[i] ?? row.id,
      })),
      extras: draft.nightlife.extras.map((row, i) => ({ ...row, id: nightExtraIds[i] ?? row.id })),
    },
    visit: {
      ...draft.visit,
      festivalDates: draft.visit.festivalDates.map((row, i) => {
        // Blank ticket rows are not sent, so the saved ones line up with the
        // filled rows in order.
        const savedEdition = Array.isArray(visit.festivalDates) ? visit.festivalDates[i] : null
        const ticketIds = ids(isRecord(savedEdition) ? savedEdition.tickets : undefined)
        let next = 0
        return {
          ...row,
          id: dateIds[i] ?? row.id,
          tickets: row.tickets.map((ticket) =>
            ticket.name.trim() || ticket.price.trim()
              ? { ...ticket, id: ticketIds[next++] ?? ticket.id }
              : ticket,
          ),
        }
      }),
      departures: draft.visit.departures.map((row, i) => ({
        ...row,
        id: departureIds[i] ?? row.id,
      })),
      eventNights: draft.visit.eventNights.map((row, i) => ({ ...row, id: nightIds[i] ?? row.id })),
      // Blank lines are not sent, so the saved ones line up with the filled
      // lines in order.
      activityOffers: (() => {
        let next = 0
        return draft.visit.activityOffers.map((row) =>
          row.name.trim() ||
          [row.durationHours, row.minAge, row.price, row.childPrice].some((f) => f.trim())
            ? { ...row, id: offerIds[next++] ?? row.id }
            : row,
        )
      })(),
    },
    guestPrices: draft.guestPrices.map((row) => ({
      ...row,
      id: row.price.trim() === '' ? null : (priceIds.get(row.kind) ?? row.id),
    })),
  }
}

/* ------------------------------------------------------------------------ */
/* Errors with no field on the form                                          */
/* ------------------------------------------------------------------------ */

/** The visit detail paths a listing of this kind may send (core visitFieldsFor). */
function visitPatterns(kinds: ListingKinds): RegExp[] {
  const names = (kinds.visit ?? []).flatMap((field) =>
    field === 'season' ? ['seasonFrom', 'seasonTo'] : [field],
  )
  if (names.length === 0) return []
  return [
    /^visit$/,
    new RegExp(`^visit\\.(${names.join('|')})$`),
    ...(names.includes('festivalDates')
      ? [
          /^visit\.festivalDates\.\d+(\.(id|startsOn|endsOn|lineup))?$/,
          /^visit\.festivalDates\.\d+\.tickets(\.\d+(\.(id|name|price))?)?$/,
        ]
      : []),
    ...(names.includes('departures') ? [/^visit\.departures\.\d+(\.(id|day|time))?$/] : []),
    ...(names.includes('languages') ? [/^visit\.languages\.\d+$/] : []),
    ...(names.includes('eventNights')
      ? [/^visit\.eventNights\.\d+(\.(id|name|day|date|details|type|startTime|closed))?$/]
      : []),
    ...(names.includes('areaServed') ? [/^visit\.areaServed\.\d+$/] : []),
    ...(names.includes('activityTypes') ? [/^visit\.activityTypes\.\d+$/] : []),
    ...(names.includes('activityOffers')
      ? [
          /^visit\.activityOffers\.\d+(\.(id|name|activityType|durationHours|minAge|level|price|childPrice))?$/,
        ]
      : []),
  ]
}

/** The paths the form shows an input or a group for, for this kind of listing. */
function placedPatterns(kinds: ListingKinds, descriptionEditable: boolean): RegExp[] {
  const out = [
    /^tagline$/,
    /^contact(\.\w+)?$/,
    /^address$/,
    /^mapUrl$/,
    /^googlePlaceId$/,
    /^(region|town|townAr)$/,
    /^amenities(\.\d+)?$/,
    /^payments(\.\w+)?$/,
    ...(kinds.guestPrices && kinds.guestPrices.length > 0
      ? [/^guestPrices(\.\d+\.(id|kind|price))?$/]
      : []),
    ...(kinds.freeEntry ? [/^freeEntry$/] : []),
    ...visitPatterns(kinds),
  ]
  if (descriptionEditable) out.push(/^description$/)
  if (kinds.hotel) out.push(/^(facilities|popularFacilities|propertyHighlights)(\.\d+)?$/)
  if (kinds.getaway) {
    out.push(
      /^stay(\.(nightlyPrice|includedGuests|maxGuests|extraGuestFee|minNights|childrenCountAsGuests|packages|weekendPrice|weekendNights|cleaningFee|cleaningNights|seasons))?$/,
      /^stay\.packages\.\d+\.(label|description|price|unit|active)$/,
      /^stay\.seasons\.\d+(\.(label|startsOn|endsOn|nightlyPrice|weekendPrice))?$/,
      /^features(\.\w+)?$/,
    )
  }
  if (kinds.hotel || kinds.getaway) {
    // The notice only (Task 12b).
    out.push(
      /^booking(\.(cancellationNoticeHours|leadTimeMinutes|maxAdvanceDays|checkInTime|checkOutTime))?$/,
    )
  }
  if (kinds.nightlife) {
    out.push(
      /^nightlife$/,
      /^nightlife\.(tableTypes|smokingSection|packages|extras)$/,
      /^nightlife\.tableTypes\.\d+(\.(id|name|note|minSeats|maxSeats))?$/,
      /^nightlife\.packages\.\d+(\.(id|name|description|drinks|price|unit|minGuests|maxGuests|nights|tableTypes|active))?$/,
      /^nightlife\.extras\.\d+(\.(id|name|price|unit|active))?$/,
      /^nightlife\.rules(\.(minAge|dressCode|holdMinutes))?$/,
    )
  }
  if (editsOpeningHours(kinds)) out.push(/^openingHours(\.\d+\.(day|opens|closes|closed))?$/)
  if (kinds.seating) {
    out.push(
      /^seatingAreas(\.\d+\.(setting|smoking|tables|label))?$/,
      /^booking(\.(cancellationNoticeHours|durationMode|lastBookingMinutes|leadTimeMinutes|minPartySize|maxPartySize|maxAdvanceDays))?$/,
      /^menu$/,
    )
  } else if (kinds.nightlife) {
    out.push(
      /^booking(\.(cancellationNoticeHours|durationMode|lastBookingMinutes|leadTimeMinutes|minPartySize|maxPartySize|maxAdvanceDays))?$/,
    )
  }
  return out
}

/** "stay.packages.0.label" as "Stay > packages 1 > label", for a person. */
export function humanisePath(path: string): string {
  const parts: string[] = []
  for (const part of path.split('.')) {
    if (/^\d+$/.test(part) && parts.length > 0) parts[parts.length - 1] += ` ${Number(part) + 1}`
    else parts.push(part.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase())
  }
  const text = parts.join(' > ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/**
 * Field errors split into those shown beside an input on this form and those
 * that have none here (a missing name or photo, a classification): the
 * notice must carry the second kind, or a refused save would point at
 * nothing.
 */
export function splitFieldErrors(
  fields: Record<string, string>,
  kinds: ListingKinds,
  descriptionEditable: boolean,
): {
  placed: Record<string, string>
  unplaced: { path: string; label: string; message: string }[]
} {
  const patterns = placedPatterns(kinds, descriptionEditable)
  const placed: Record<string, string> = {}
  const unplaced: { path: string; label: string; message: string }[] = []
  for (const [path, message] of Object.entries(fields)) {
    if (patterns.some((pattern) => pattern.test(path))) placed[path] = message
    else unplaced.push({ path, label: humanisePath(path), message })
  }
  return { placed, unplaced }
}
