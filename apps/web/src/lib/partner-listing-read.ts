import {
  CONTACT_FIELDS,
  STAY_FEATURES,
  STAY_PACKAGE_UNITS,
  amenitiesFor,
  canBeFreeEntry,
  canHaveBrand,
  guestPricesFor,
  runsOnDates,
  visitFieldsFor,
  canHaveRoomTypes,
  canHaveSeatingAreas,
  canTakeBookings,
  isWholePropertyStay,
  isNightlifeListing,
  lastBookingOf,
  weekendNightsOf,
  type StayPackageUnit,
} from '@vardenia/core'
import { DEFAULT_LOCALE } from '@vardenia/i18n'
import { DAY_ORDER, type DayKey } from './hours'
import { isMagazineListing } from './website-location-note'
import {
  PAYMENT_METHODS,
  descriptionParagraphs,
  type ListingDraft,
  type ListingKinds,
  type MenuDraft,
} from './partner-listing-edit'

/**
 * A stored listing as the partner "Listing details" form's starting values
 * (Task 12a, 21 November 2026). Pure; lib/partner-listing-details reads the
 * documents. Server side only (it imports the core package entry).
 */

export interface EditableListing {
  id: number
  name: string
  kinds: ListingKinds
  /** May add branches (core canHaveBrand: any listing with a kind since 11 Dec 2026). */
  restaurant: boolean
  /** False when the description has formatting a plain textarea would lose. */
  descriptionEditable: boolean
  /**
   * The name to send with every change made off the default language: this
   * language's name, else the default one, else any (lib/partner-listing-edit
   * PatchOptions). Empty when no name is known.
   */
  requiredName: string
  /**
   * The magazine region and city of a listing that carries a magazine place
   * (a magazine form, or a branch split from one), for the note under its pin
   * (lib/website-location-note). Null for any other listing. Read only.
   */
  magazine: { governorate: string | null; city: string | null } | null
  initial: ListingDraft
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '')

const num = (value: unknown): string =>
  typeof value === 'number' && Number.isFinite(value) ? String(value) : ''

const list = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []

const rows = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null)
    : []

/** A positive whole number as saved, or the engine's default. */
const positiveOr = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback

/**
 * The menu file: a populated media row (url, filename, mimeType), or a bare id
 * when only that was read. Null when there is none.
 */
function menuDraft(value: unknown): MenuDraft | null {
  if (typeof value === 'number' || (typeof value === 'string' && value !== '')) {
    const id = Number(value)
    return Number.isFinite(id) ? { id, url: '', name: '', mimeType: '' } : null
  }
  if (typeof value !== 'object' || value === null) return null
  const row = value as Record<string, unknown>
  const id = Number(row.id)
  if (!Number.isFinite(id)) return null
  return { id, url: str(row.url), name: str(row.filename), mimeType: str(row.mimeType) }
}

/**
 * A localized value read with locale 'all' (`{ en: ..., ar: ... }`): the
 * default language's, else the first other language's that is not blank.
 */
export function anyLanguage(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value !== 'object' || value === null) return ''
  const byLocale = value as Record<string, unknown>
  const first = str(byLocale[DEFAULT_LOCALE]).trim()
  if (first) return str(byLocale[DEFAULT_LOCALE])
  for (const other of Object.values(byLocale)) if (str(other).trim()) return str(other)
  return ''
}

/**
 * What the form's query reads (lib/partner-listing-details). Every listing
 * field toEditable uses must be here: one left out opens the form empty, and
 * the next save then replaces what was stored (nightlife, 22 December 2026).
 * The test checks the two against each other. `menu` is read on its own, one
 * level deep.
 */
export const EDITABLE_SELECT = {
  name: true,
  subcategories: true,
  tagline: true,
  description: true,
  contact: true,
  address: true,
  mapUrl: true,
  googlePlaceId: true,
  // The website's region and town, which the partner edits, and the
  // magazine's, read only, for the note under the pin.
  region: true,
  town: true,
  townAr: true,
  governorate: true,
  city: true,
  submission: true,
  paidWith: true,
  amenities: true,
  payments: true,
  guestPrices: true,
  freeEntry: true,
  visit: true,
  facilities: true,
  popularFacilities: true,
  propertyHighlights: true,
  stay: true,
  features: true,
  seatingAreas: true,
  // Table types, packages, extras and house rules of a nightlife venue.
  nightlife: true,
  openingHours: true,
  // Only the three keys an owner may change are read into the form
  // (partner-listing-read); the rest of the group stays on the server.
  booking: true,
} as const

/**
 * One stored listing as the form's starting values.
 *
 * `all` is the same listing read with locale 'all' (name and stay only).
 * Required localized values - the name, each package's name - must exist in
 * the language a save is made in, or Payload refuses the save on a field the
 * partner never touched. So a blank package name is filled from the default
 * language, else from any language that has one (scenario: a package added
 * from the Arabic page, then the English page), which is what guests already
 * see through fallback; and `requiredName` is worked out the same way. Only
 * required values: package descriptions stay blank.
 */
export function toEditable(
  doc: Record<string, unknown>,
  all?: Record<string, unknown> | null,
): EditableListing {
  const subcategories = list(doc.subcategories)
  const kinds: ListingKinds = {
    hotel: canHaveRoomTypes(subcategories),
    getaway: isWholePropertyStay(subcategories),
    seating: canHaveSeatingAreas(subcategories),
    // Only when true, so every other kind of listing reads exactly as before.
    ...(isNightlifeListing(subcategories) ? { nightlife: true } : {}),
    canBook: canTakeBookings(subcategories),
    amenities: amenitiesFor(subcategories),
    guestPrices: guestPricesFor(subcategories),
    freeEntry: canBeFreeEntry(subcategories),
    visit: visitFieldsFor(subcategories),
    runsOnDates: runsOnDates(subcategories),
  }
  const visit = (doc.visit ?? {}) as Record<string, unknown>
  const numText = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
  // One box per kind of price this place may state, filled from what is saved.
  const savedPrices = new Map(rows(doc.guestPrices).map((row) => [str(row.kind), row] as const))
  const paragraphs = descriptionParagraphs(doc.description)
  const contact = (doc.contact ?? {}) as Record<string, unknown>
  const stay = (doc.stay ?? {}) as Record<string, unknown>
  const features = (doc.features ?? {}) as Record<string, unknown>
  const fallbackLabels = new Map(
    rows(((all?.stay ?? {}) as Record<string, unknown>).packages).map((row) => [
      String(row.id ?? ''),
      anyLanguage(row.label),
    ]),
  )
  const payments = (doc.payments ?? {}) as Record<string, unknown>
  const booking = (doc.booking ?? {}) as Record<string, unknown>

  return {
    id: Number(doc.id),
    name: str(doc.name),
    kinds,
    restaurant: canHaveBrand(subcategories),
    descriptionEditable: paragraphs !== null,
    requiredName: str(doc.name).trim() ? str(doc.name) : anyLanguage(all?.name),
    magazine: isMagazineListing(doc as Parameters<typeof isMagazineListing>[0])
      ? { governorate: str(doc.governorate) || null, city: str(doc.city) || null }
      : null,
    initial: {
      tagline: str(doc.tagline),
      description: (paragraphs ?? []).join('\n'),
      contact: Object.fromEntries(
        CONTACT_FIELDS.map((field) => [field, str(contact[field])]),
      ) as ListingDraft['contact'],
      address: str(doc.address),
      mapUrl: str(doc.mapUrl),
      googlePlaceId: str(doc.googlePlaceId),
      region: str(doc.region),
      town: str(doc.town),
      townAr: str(doc.townAr),
      amenities: list(doc.amenities),
      payments: Object.fromEntries(
        PAYMENT_METHODS.map((method) => [method, payments[method] === true]),
      ) as ListingDraft['payments'],
      facilities: list(doc.facilities),
      popularFacilities: list(doc.popularFacilities),
      propertyHighlights: list(doc.propertyHighlights),
      stay: {
        nightlyPrice: num(stay.nightlyPrice),
        includedGuests: num(stay.includedGuests),
        maxGuests: num(stay.maxGuests),
        extraGuestFee: num(stay.extraGuestFee),
        childrenCountAsGuests: stay.childrenCountAsGuests !== false,
        minNights: num(stay.minNights),
        weekendPrice: num(stay.weekendPrice),
        weekendNights: weekendNightsOf(
          typeof stay.weekendNights === 'string' ? stay.weekendNights : null,
        ),
        cleaningFee: num(stay.cleaningFee),
        cleaningNights: num(stay.cleaningNights) || '0',
        seasons: rows(stay.seasons).map((row, index) => ({
          key: `season-${String(row.id ?? index)}`,
          id: typeof row.id === 'string' && row.id ? row.id : null,
          label: str(row.label),
          startsOn: str(row.startsOn).slice(0, 10),
          endsOn: str(row.endsOn).slice(0, 10),
          nightlyPrice: num(row.nightlyPrice),
          weekendPrice: num(row.weekendPrice),
        })),
        packages: rows(stay.packages).map((row, index) => ({
          key: `package-${String(row.id ?? index)}`,
          id: typeof row.id === 'string' && row.id ? row.id : null,
          label:
            str(row.label) ||
            (typeof row.id === 'string' && row.id ? (fallbackLabels.get(row.id) ?? '') : ''),
          description: str(row.description),
          price: num(row.price),
          unit: (STAY_PACKAGE_UNITS as readonly string[]).includes(str(row.unit))
            ? (row.unit as StayPackageUnit)
            : 'per-stay',
          active: row.active !== false,
          nights: num(row.nights),
          arrivalDay:
            typeof row.arrivalDay === 'number' && row.arrivalDay >= 0 && row.arrivalDay <= 6
              ? String(row.arrivalDay)
              : '',
          availableFrom: str(row.availableFrom).slice(0, 10),
          availableTo: str(row.availableTo).slice(0, 10),
        })),
      },
      features: Object.fromEntries(
        STAY_FEATURES.map((feature) => [feature, features[feature] === true]),
      ) as ListingDraft['features'],
      seatingAreas: rows(doc.seatingAreas).map((row, index) => ({
        key: `area-${String(row.id ?? index)}`,
        id: typeof row.id === 'string' && row.id ? row.id : null,
        setting: row.setting === 'outdoor' ? 'outdoor' : 'indoor',
        smoking: row.smoking === true,
        tables: num(row.tables),
        label: str(row.label),
      })),
      nightlife: (() => {
        const n = (doc.nightlife ?? {}) as Record<string, unknown>
        const r = (n.rules ?? {}) as Record<string, unknown>
        const rowId = (row: Record<string, unknown>) =>
          typeof row.id === 'string' && row.id ? row.id : null
        return {
          tableTypes: rows(n.tableTypes).map((row, index) => ({
            key: `table-${String(row.id ?? index)}`,
            id: rowId(row),
            name: str(row.name),
            note: str(row.note),
            minSeats: num(row.minSeats),
            maxSeats: num(row.maxSeats),
          })),
          packages: rows(n.packages).map((row, index) => ({
            key: `night-package-${String(row.id ?? index)}`,
            id: rowId(row),
            name: str(row.name),
            description: str(row.description),
            drinks: str(row.drinks),
            price: num(row.price),
            unit: row.unit === 'per-guest' ? ('per-guest' as const) : ('per-table' as const),
            minGuests: num(row.minGuests),
            maxGuests: num(row.maxGuests),
            nights: list(row.nights),
            tableTypes: list(row.tableTypes),
            active: row.active !== false,
          })),
          smokingSection: n.smokingSection === true,
          extras: rows(n.extras).map((row, index) => ({
            key: `night-extra-${String(row.id ?? index)}`,
            id: rowId(row),
            name: str(row.name),
            price: num(row.price),
            unit:
              row.unit === 'per-guest' || row.unit === 'per-table'
                ? (row.unit as 'per-guest' | 'per-table')
                : ('each' as const),
            active: row.active !== false,
          })),
          rules: {
            minAge: num(r.minAge),
            dressCode: str(r.dressCode),
            holdMinutes: num(r.holdMinutes),
          },
        }
      })(),
      // Read for every listing; the form and the patch builder use them for
      // every place that is not a stay (lib/partner-listing-edit
      // editsOpeningHours, 15 December 2026).
      openingHours: rows(doc.openingHours).map((row) => ({
        ...(typeof row.id === 'string' && row.id ? { id: row.id } : {}),
        day: (DAY_ORDER as readonly string[]).includes(str(row.day)) ? (row.day as DayKey) : 'mon',
        opens: str(row.opens),
        closes: str(row.closes),
        closed: row.closed === true,
      })),
      booking: {
        enabled: booking.enabled === true,
        cancellationNoticeHours:
          typeof booking.cancellationNoticeHours === 'number' &&
          Number.isFinite(booking.cancellationNoticeHours)
            ? booking.cancellationNoticeHours
            : null,
        durationMode: booking.durationMode === 'open' ? 'open' : '2h',
        lastBookingMinutes: lastBookingOf(booking.lastBookingMinutes),
        // Unset reads as the engine does: no lead time (lib/availability).
        leadTimeMinutes:
          typeof booking.leadTimeMinutes === 'number' && Number.isFinite(booking.leadTimeMinutes)
            ? booking.leadTimeMinutes
            : 0,
        // Unset reads as the engine does (lib/availability DEFAULTS).
        minPartySize: positiveOr(booking.minPartySize, 1),
        maxPartySize: positiveOr(booking.maxPartySize, 20),
        maxAdvanceDays: positiveOr(booking.maxAdvanceDays, 365),
        checkInTime: typeof booking.checkInTime === 'string' ? booking.checkInTime : '',
        checkOutTime: typeof booking.checkOutTime === 'string' ? booking.checkOutTime : '',
        // Whole nights only; anything else reads as not set (10 December 2026).
        maxNights:
          typeof booking.maxDurationMinutes === 'number' &&
          booking.maxDurationMinutes >= 1440 &&
          booking.maxDurationMinutes % 1440 === 0
            ? String(booking.maxDurationMinutes / 1440)
            : '',
      },
      menu: menuDraft(doc.menu),
      guestPrices: (kinds.guestPrices ?? []).map((kind) => {
        const row = savedPrices.get(kind)
        return {
          key: `price-${kind}`,
          id: row && typeof row.id === 'string' && row.id ? row.id : null,
          kind,
          price: row && row.price !== null && row.price !== undefined ? String(row.price) : '',
        }
      }),
      freeEntry: doc.freeEntry === true,
      visit: {
        festivalDates: rows(visit.festivalDates).map((row, index) => ({
          key: `edition-${String(row.id ?? index)}`,
          id: typeof row.id === 'string' && row.id ? row.id : null,
          startsOn: str(row.startsOn),
          endsOn: str(row.endsOn),
          lineup: str(row.lineup),
          tickets: rows(row.tickets).map((ticket, t) => ({
            key: `ticket-${String(ticket.id ?? `${index}-${t}`)}`,
            id: typeof ticket.id === 'string' && ticket.id ? ticket.id : null,
            name: str(ticket.name),
            price: numText(ticket.price),
          })),
        })),
        lineup: str(visit.lineup),
        ticketUrl: str(visit.ticketUrl),
        meetingPoint: str(visit.meetingPoint),
        departures: rows(visit.departures).map((row, index) => ({
          key: `departure-${String(row.id ?? index)}`,
          id: typeof row.id === 'string' && row.id ? row.id : null,
          day: (DAY_ORDER as readonly string[]).includes(str(row.day))
            ? (row.day as DayKey)
            : 'mon',
          time: str(row.time),
        })),
        durationHours: numText(visit.durationHours),
        maxGroupSize: numText(visit.maxGroupSize),
        languages: list(visit.languages),
        included: str(visit.included),
        seasonFrom: numText(visit.seasonFrom),
        seasonTo: numText(visit.seasonTo),
        eventNights: rows(visit.eventNights).map((row, index) => ({
          key: `night-${String(row.id ?? index)}`,
          id: typeof row.id === 'string' && row.id ? row.id : null,
          name: str(row.name),
          day: (DAY_ORDER as readonly string[]).includes(str(row.day)) ? (row.day as DayKey) : '',
          date: str(row.date),
          details: str(row.details),
          type: str(row.type),
          startTime: str(row.startTime),
          closed: row.closed === true,
        })),
        kitchenClosesAt: str(visit.kitchenClosesAt),
        barClosesAt: str(visit.barClosesAt),
        serviceType: str(visit.serviceType),
        areaServed: list(visit.areaServed),
        activityTypes: list(visit.activityTypes),
        activityOffers: rows(visit.activityOffers).map((row, index) => ({
          key: `offer-${String(row.id ?? index)}`,
          id: typeof row.id === 'string' && row.id ? row.id : null,
          name: str(row.name),
          activityType: str(row.activityType),
          durationHours: numText(row.durationHours),
          minAge: numText(row.minAge),
          level: str(row.level),
          price: numText(row.price),
          childPrice: numText(row.childPrice),
        })),
      },
    },
  }
}
