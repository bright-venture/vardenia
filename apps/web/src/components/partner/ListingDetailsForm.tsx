'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from '../../i18n/routing'
import { CONTACT_FIELDS, type ContactField } from '@vardenia/core/contact'
import {
  HOTEL_FACILITIES,
  MAX_POPULAR_FACILITIES,
  MAX_PROPERTY_HIGHLIGHTS,
  PROPERTY_HIGHLIGHTS,
  RETIRED_PROPERTY_HIGHLIGHTS,
} from '@vardenia/core/hotel-options'
import {
  MAX_STAY_PACKAGES,
  MAX_STAY_SEASONS,
  STAY_MAX_CLEANING_NIGHTS,
  STAY_FEATURES,
  STAY_PACKAGE_UNITS,
  type StayFeature,
  type StayPackageUnit,
} from '@vardenia/core/stay'
import { MAX_SEATING_AREAS } from '@vardenia/core/seating'
import { AMENITIES, GUEST_PRICE_KINDS } from '@vardenia/core/attributes'
import {
  PAYMENT_METHODS,
  adoptRowIds,
  buildListingPatch,
  readSaveErrors,
  splitFieldErrors,
  editsOpeningHours,
  toggleFacility,
  type BookingDraft,
  type PaymentMethod,
  type ListingDraft,
  type ListingKinds,
  type PackageRow,
  type SeasonRow,
  type SeatingRow,
  type StayDraft,
} from '../../lib/partner-listing-edit'
import { UPLOAD_MAX_BYTES } from '../../lib/upload-limits'
import { CheckboxGroup, Field } from './PartnerField'
import { PlaceSearch } from '../PlaceSearch'
import { WebsiteLocationFields } from '../WebsiteLocationFields'
import { magazineNote, type MagazineLocation } from '../../lib/website-location-note'
import { BookingSettings } from './BookingSettings'
import { StayPricePreview } from './StayPricePreview'
import { PackageRules, weekdayName, type PackageRuleValues } from '../listing/PackageRules'
import { dateLocale } from '../../lib/beirut'
import { weekendNightsWords } from '../../lib/weekend-nights'
import { SERVICE_TIME_FIELDS } from '@vardenia/core/attributes'
import { formatUsd } from '@vardenia/core/price-quote'
import { isLocale } from '@vardenia/i18n'
import { NightlifeSetupFields } from './NightlifeSetupFields'
import { VisitDetailsFields } from './VisitDetailsFields'
import { OpeningHoursEditor, hasUsableHours, openingHoursProblems } from './OpeningHoursEditor'
import {
  ERROR_TEXT,
  HINT,
  LABEL,
  LINK,
  NOTICE_ERROR,
  NOTICE_INFO,
  NOTICE_SUCCESS,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
} from '../formStyles'

/**
 * One listing's public details, edited by its owner (Task 12a, 21 November
 * 2026): the words, the contact details, the address and map link, and per
 * kind of place the hotel facilities, the guest house's stay prices, packages
 * and features, or the restaurant's seating areas.
 *
 * Saved through Payload's own update, `PATCH /api/businesses/:id`, in the
 * page's language, sending only the fields that changed (lib/partner-listing-
 * edit builds the body). The server's refusals are shown as written: beside
 * the field when Payload names one, above the button otherwise.
 *
 * Built only from the shared form strings (formStyles) and the dashboard's
 * existing section pattern; no styles of its own.
 */

export interface DetailsFormListing {
  id: number
  name: string
  kinds: ListingKinds
  descriptionEditable: boolean
  /** Sent with every change off the default language (PatchOptions). */
  requiredName: string | null
  /**
   * The magazine region and city, for a listing with a magazine place: a note
   * appears under the pin when it is elsewhere (lib/website-location-note).
   * Absent or null for any other listing.
   */
  magazine?: MagazineLocation | null
  initial: ListingDraft
}

const FEATURE_KEY: Record<StayFeature, string> = {
  musicAllowed: 'featureMusicAllowed',
  eventsHosted: 'featureEventsHosted',
  partiesAllowed: 'featurePartiesAllowed',
  gardenAccess: 'featureGardenAccess',
  barbecue: 'featureBarbecue',
  pool: 'featurePool',
}

const PAYMENT_KEY: Record<PaymentMethod, string> = {
  cash: 'paymentCash',
  card: 'paymentCard',
  whish: 'paymentWhish',
  omt: 'paymentOmt',
}

const CLEANING_NIGHT_OPTIONS = ['cleaningNights0', 'cleaningNights1', 'cleaningNights2'] as const

/** A package row's rules as the conditions line reads them. */
function packageRuleValues(row: PackageRow): PackageRuleValues {
  const nights = Number(row.nights)
  const iso = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null)
  return {
    nights: row.nights.trim() !== '' && Number.isInteger(nights) && nights >= 1 ? nights : null,
    arrivalDay: row.arrivalDay === '' ? null : Number(row.arrivalDay),
    availableFrom: iso(row.availableFrom),
    availableTo: iso(row.availableTo),
  }
}

/** What each way of charging a package means, with an example (10 December 2026). */
const UNIT_HINT_KEY: Record<StayPackageUnit, string> = {
  'per-stay': 'unitPerStayHint',
  'per-night': 'unitPerNightHint',
  'per-person-per-night': 'unitPerPersonPerNightHint',
}

const UNIT_KEY: Record<StayPackageUnit, string> = {
  'per-night': 'unitPerNight',
  'per-stay': 'unitPerStay',
  'per-person-per-night': 'unitPerPersonPerNight',
}

const MENU_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp,image/avif'

const SECTION = 'border-ink-100 mt-8 border-t pt-6'
const SECTION_TITLE = 'text-ink-500 font-mono text-[11px] uppercase tracking-[0.14em]'
const CHECK = 'flex min-h-[44px] items-center gap-2 text-sm text-ink-900'
/** A part of the Stay prices section (10 December 2026). */
const GROUP = 'border-ink-100 mt-8 border-t pt-6'
const GROUP_TITLE = 'text-ink-900 text-sm font-semibold'

let rowCounter = 0
const newKey = (prefix: string) => `${prefix}-new-${++rowCounter}`

/** The contact fields shown open, and the rest folded (22 December 2026). */
const FOLDED_CONTACT: readonly ContactField[] = ['tiktok', 'snapchat', 'youtube', 'x', 'linkedin']
const MAIN_CONTACT: readonly ContactField[] = CONTACT_FIELDS.filter(
  (f) => !FOLDED_CONTACT.includes(f),
)

export function ListingDetailsForm({
  listing,
  locale,
  dir,
  showName,
}: {
  listing: DetailsFormListing
  locale: string
  dir: 'ltr' | 'rtl'
  showName: boolean
}) {
  const t = useTranslations('partnerDetails')
  const locT = useTranslations('websiteLocation')
  const router = useRouter()
  const { kinds } = listing
  const id = (name: string) => `listing-${listing.id}-${name}`

  const [initial, setInitial] = useState(listing.initial)
  const [draft, setDraft] = useState(listing.initial)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ kind: 'success' | 'info' | 'error'; text: string } | null>(
    null,
  )
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [menuBusy, setMenuBusy] = useState(false)
  const [menuError, setMenuError] = useState<string | null>(null)
  /** The magazine region and city of the place just picked on Google, for the note. */
  const [pinMagazine, setPinMagazine] = useState<MagazineLocation | null>(null)
  const note = magazineNote({
    magazine: listing.magazine ?? null,
    region: draft.region,
    town: draft.town,
    townAr: draft.townAr,
    locale,
    pin: pinMagazine,
  })

  const label = (option: { en: string; ar: string }) => (locale === 'ar' ? option.ar : option.en)

  function update(change: Partial<ListingDraft>) {
    setDraft((current) => ({ ...current, ...change }))
    setNotice(null)
  }
  const setStay = (change: Partial<StayDraft>) => update({ stay: { ...draft.stay, ...change } })
  /** A season in one sentence, so the owner sees when its price applies. */
  const seasonSummary = (row: SeasonRow): string | null => {
    const iso = /^\d{4}-\d{2}-\d{2}$/
    const nightly = Number(row.nightlyPrice)
    if (!iso.test(row.startsOn) || !iso.test(row.endsOn) || row.nightlyPrice.trim() === '') {
      return null
    }
    if (!Number.isFinite(nightly) || row.endsOn < row.startsOn) return null
    const day = (value: string) =>
      new Intl.DateTimeFormat(dateLocale(isLocale(locale) ? locale : 'en'), {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(`${value}T00:00:00Z`))
    const usd = (value: number) => `\u2066${formatUsd(value)}\u2069`
    const weekend = Number(row.weekendPrice)
    const args = { from: day(row.startsOn), to: day(row.endsOn), price: usd(nightly) }
    return row.weekendPrice.trim() !== '' && Number.isFinite(weekend)
      ? t('seasonSummaryWeekend', {
          ...args,
          weekend: usd(weekend),
          days: weekendNightsWords(
            draft.stay.weekendNights,
            dateLocale(isLocale(locale) ? locale : 'en'),
          ),
        })
      : t('seasonSummary', args)
  }
  const setSeason = (index: number, change: Partial<SeasonRow>) =>
    setStay({
      seasons: draft.stay.seasons.map((row, i) => (i === index ? { ...row, ...change } : row)),
    })
  const setPackage = (index: number, change: Partial<PackageRow>) =>
    setStay({
      packages: draft.stay.packages.map((row, i) => (i === index ? { ...row, ...change } : row)),
    })
  const setArea = (index: number, change: Partial<SeatingRow>) =>
    update({
      seatingAreas: draft.seatingAreas.map((row, i) => (i === index ? { ...row, ...change } : row)),
    })

  /**
   * Upload a menu file to the media collection (the same route the room photos
   * use) and make it the draft menu. It is on the listing only after Save. The
   * server refuses anything but photos and PDF and checks the file's bytes
   * (hooks/guardPartnerUpload); the size is checked here first to spare a
   * slow upload that would be refused.
   */
  async function uploadMenu(file: File) {
    setMenuError(null)
    if (file.size > UPLOAD_MAX_BYTES) {
      setMenuError(t('menuTooLarge'))
      return
    }
    setMenuBusy(true)
    try {
      const form = new FormData()
      form.append('file', file)
      form.append('_payload', JSON.stringify({ alt: listing.name }))
      const response = await fetch('/api/media', {
        method: 'POST',
        body: form,
        credentials: 'same-origin',
      })
      const body = (await response.json().catch(() => null)) as {
        doc?: { id?: number; url?: string; filename?: string; mimeType?: string }
        errors?: { message?: string }[]
      } | null
      const doc = body?.doc
      if (!response.ok || !doc || typeof doc.id !== 'number') {
        // The platform refuses an oversized body with a 413 or a page that is
        // not JSON; either way the cause is the size.
        setMenuError(
          response.status === 413 || (!response.ok && body === null)
            ? t('menuTooLarge')
            : (body?.errors?.[0]?.message ?? t('menuFailed')),
        )
        return
      }
      update({
        menu: {
          id: doc.id,
          url: doc.url ?? '',
          name: doc.filename ?? file.name,
          mimeType: doc.mimeType ?? file.type,
        },
      })
    } catch {
      setMenuError(t('menuFailed'))
    } finally {
      setMenuBusy(false)
    }
  }

  async function save() {
    setFieldErrors({})
    setNotice(null)
    // The website location is optional (18 December 2026): empty until the
    // place is picked on Google or chosen here, so nothing is checked for it.
    if (editsOpeningHours(kinds)) {
      // Opening hours and booking (Task 6). A time the admin field would refuse,
      // or booking switched on with no hours to book against, is said here
      // rather than saved and discovered by a guest.
      const hoursChanged =
        JSON.stringify(initial.openingHours) !== JSON.stringify(draft.openingHours)
      const bookingChanged = JSON.stringify(initial.booking) !== JSON.stringify(draft.booking)
      const hoursError =
        openingHoursProblems(draft.openingHours).length > 0
          ? t('hoursInvalid')
          : // A restaurant (lib/booking-hours, as the server judges it).
            kinds.seating &&
              draft.booking.enabled &&
              (hoursChanged || bookingChanged) &&
              !hasUsableHours(draft.openingHours)
            ? t('hoursRequiredForBooking')
            : null
      if (hoursError) {
        setFieldErrors({ openingHours: hoursError })
        setNotice({ kind: 'error', text: t('fixFields') })
        return
      }
    }
    const { body, problems } = buildListingPatch(initial, draft, kinds, {
      descriptionEditable: listing.descriptionEditable,
      dir,
      requiredName: listing.requiredName,
    })
    if (Object.keys(problems).length > 0) {
      setFieldErrors(
        Object.fromEntries(
          Object.keys(problems).map((p) => [
            p,
            p === 'booking.cancellationNoticeHours'
              ? t('bookingNoticeInvalid')
              : p === 'booking.leadTimeMinutes'
                ? t('bookingLeadTimeInvalid')
                : p === 'booking.minPartySize' || p === 'booking.maxPartySize'
                  ? t('partyInvalid')
                  : p === 'booking.maxAdvanceDays'
                    ? t('advanceInvalid')
                    : p === 'booking.maxNights'
                      ? t('maxNightsInvalid')
                      : problems[p] === 'required' && p.includes('.tickets.')
                        ? t('visitTicketNameRequired')
                        : problems[p] === 'required' && p.startsWith('visit.activityOffers.')
                          ? t('visitOfferNameRequired')
                          : problems[p] === 'unticked'
                            ? t('visitOfferKindUnticked')
                            : problems[p] === 'required'
                              ? t('visitNameRequired')
                              : problems[p] === 'date' && p.startsWith('visit.eventNights.')
                                ? t('visitNightWhen')
                                : problems[p] === 'date'
                                  ? t('visitDateInvalid')
                                  : problems[p] === 'url'
                                    ? t('visitLinkInvalid')
                                    : problems[p] === 'time' && p.startsWith('visit.')
                                      ? t('visitTimeInvalid')
                                      : problems[p] === 'order'
                                        ? t('checkTimesOrder')
                                        : problems[p] === 'time'
                                          ? t('checkTimeInvalid')
                                          : t('invalidNumber'),
          ]),
        ),
      )
      setNotice({ kind: 'error', text: t('fixFields') })
      return
    }
    if (Object.keys(body).length === 0) {
      setNotice({ kind: 'info', text: t('nothingChanged') })
      return
    }
    setBusy(true)
    try {
      const response = await fetch(
        `/api/businesses/${listing.id}?locale=${encodeURIComponent(locale)}&depth=0`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(body),
        },
      )
      const json = (await response.json().catch(() => null)) as unknown
      if (response.ok) {
        const next = adoptRowIds(draft, (json as { doc?: unknown } | null)?.doc)
        setInitial(next)
        setDraft(next)
        setNotice({ kind: 'success', text: t('saved') })
        router.refresh()
        return
      }
      const { fields, message } = readSaveErrors(json)
      // Errors with no input here (a missing name or photo) go in the notice,
      // or a refused save would point at nothing.
      const { placed, unplaced } = splitFieldErrors(fields, kinds, listing.descriptionEditable)
      setFieldErrors(placed)
      const parts = [
        Object.keys(placed).length > 0 ? t('fixFields') : null,
        unplaced.length > 0
          ? t('notSaved', {
              problems: unplaced.map((u) => `${u.label}: ${u.message}`).join(' '),
            })
          : null,
      ].filter(Boolean)
      setNotice({
        kind: 'error',
        text: parts.length > 0 ? parts.join(' ') : (message ?? t('error')),
      })
    } catch {
      setNotice({ kind: 'error', text: t('error') })
    } finally {
      setBusy(false)
    }
  }

  // Any guest price refused (`guestPrices.1.price`): one line, under the first box.
  const priceError =
    fieldErrors.guestPrices ??
    Object.entries(fieldErrors).find(([path]) => path.startsWith('guestPrices.'))?.[1]
  // A server refusal names a row (`openingHours.2.opens`); the editor shows one line.
  const hoursError =
    fieldErrors.openingHours ??
    Object.entries(fieldErrors).find(([path]) => path.startsWith('openingHours.'))?.[1]

  // The kitchen's and the bar's closing times sit with the opening hours.
  const serviceTimeFields = SERVICE_TIME_FIELDS.filter((field) => kinds.visit?.includes(field))
  const visitFields = (kinds.visit ?? []).filter(
    (field) => !(SERVICE_TIME_FIELDS as readonly string[]).includes(field),
  )
  const popularFull = draft.popularFacilities.length >= MAX_POPULAR_FACILITIES
  const highlightsFull = draft.propertyHighlights.length >= MAX_PROPERTY_HIGHLIGHTS

  const renderContact = (fields: readonly ContactField[]) =>
    fields.map((field: ContactField) => (
      <Field
        key={field}
        fieldId={id(`contact-${field}`)}
        error={fieldErrors[`contact.${field}`]}
        title={t(field)}
      >
        {(props) => (
          <input
            {...props}
            dir="ltr"
            type={
              field === 'email'
                ? 'email'
                : field === 'phone' || field === 'whatsapp'
                  ? 'tel'
                  : 'text'
            }
            autoComplete="off"
            maxLength={300}
            value={draft.contact[field]}
            onChange={(e) => update({ contact: { ...draft.contact, [field]: e.target.value } })}
          />
        )}
      </Field>
    ))

  return (
    <section className="mt-10" aria-labelledby={id('title')}>
      {showName ? (
        <h2 id={id('title')} className="font-display text-ink-900 text-2xl">
          {listing.name}
        </h2>
      ) : (
        <h2 id={id('title')} className="sr-only">
          {listing.name}
        </h2>
      )}

      <form
        className="partner-editor"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <div className="partner-actions">
          <select
            aria-label={t('jump')}
            value=""
            onChange={(event) => {
              const target = document.getElementById(event.currentTarget.value)
              target?.focus({ preventScroll: true })
              target?.scrollIntoView({ block: 'start' })
            }}
          >
            <option value="" disabled>
              {t('jump')}
            </option>
            <option value={id('section-about')}>{t('about')}</option>
            <option value={id('section-contact')}>{t('contact')}</option>
            <option value={id('section-location')}>{t('location')}</option>
            {visitFields.length > 0 && (
              <option value={id('section-visitTitle')}>{t('visitTitle')}</option>
            )}
            {((kinds.guestPrices?.length ?? 0) > 0 || kinds.freeEntry) && (
              <option value={id('section-guestPricesTitle')}>{t('guestPricesTitle')}</option>
            )}
            <option value={id('section-amenities')}>{t('amenities')}</option>
            {kinds.canBook !== false && (
              <option value={id('section-payments')}>{t('payments')}</option>
            )}
            {kinds.hotel && (
              <option value={id('section-facilitiesTitle')}>{t('facilitiesTitle')}</option>
            )}
            {kinds.getaway && <option value={id('section-stayTitle')}>{t('stayTitle')}</option>}
            {kinds.seating && (
              <option value={id('section-seatingTitle')}>{t('seatingTitle')}</option>
            )}
            {(kinds.hotel || kinds.getaway) && (
              <>
                <option value={id('section-checkTimesTitle')}>{t('checkTimesTitle')}</option>
                <option value={id('section-cancellationTitle')}>{t('cancellationTitle')}</option>
              </>
            )}
            {editsOpeningHours(kinds) && (
              <option value={id('section-hoursTitle')}>{t('hoursTitle')}</option>
            )}
            {kinds.nightlife && <option value={id('section-nlTitle')}>{t('nlTitle')}</option>}
            {(kinds.seating || kinds.nightlife) && (
              <option value={id('section-bookingTitle')}>{t('bookingTitle')}</option>
            )}
            {kinds.seating && <option value={id('section-menuTitle')}>{t('menuTitle')}</option>}
          </select>
          {notice ? (
            <p
              className={`${
                notice.kind === 'success'
                  ? NOTICE_SUCCESS
                  : notice.kind === 'info'
                    ? NOTICE_INFO
                    : NOTICE_ERROR
              } mb-4`}
              role={notice.kind === 'error' ? 'alert' : 'status'}
            >
              {notice.text}
            </p>
          ) : null}
          <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
            {busy ? t('saving') : t('save')}
          </button>
        </div>

        {/* About */}
        <fieldset id={id('section-about')} tabIndex={-1} className={SECTION}>
          <legend className={SECTION_TITLE}>{t('about')}</legend>
          <div className="mt-4 space-y-5">
            <Field
              fieldId={id('tagline')}
              error={fieldErrors['tagline']}
              title={t('tagline')}
              hint={t('taglineHint')}
            >
              {(props) => (
                <input
                  {...props}
                  dir="auto"
                  maxLength={120}
                  value={draft.tagline}
                  onChange={(e) => update({ tagline: e.target.value })}
                />
              )}
            </Field>
            {listing.descriptionEditable ? (
              <Field
                fieldId={id('description')}
                error={fieldErrors.description}
                title={t('description')}
                hint={t('descriptionHint')}
              >
                {(props) => (
                  <textarea
                    {...props}
                    dir="auto"
                    rows={6}
                    maxLength={5000}
                    value={draft.description}
                    onChange={(e) => update({ description: e.target.value })}
                  />
                )}
              </Field>
            ) : (
              <div>
                <p className={LABEL}>{t('description')}</p>
                <p className={`${NOTICE_INFO} mt-1`}>{t('descriptionLocked')}</p>
              </div>
            )}
          </div>
        </fieldset>

        {/* Contact */}
        <fieldset id={id('section-contact')} tabIndex={-1} className={SECTION}>
          <legend className={SECTION_TITLE}>{t('contact')}</legend>
          <p className={HINT}>{t('contactHint')}</p>
          {/* The five most places have, then the other social networks folded
              away (22 December 2026). Open when one holds a value or a problem. */}
          <div className="mt-4 grid gap-5 sm:grid-cols-2">{renderContact(MAIN_CONTACT)}</div>
          <details
            className="mt-5"
            open={
              FOLDED_CONTACT.some(
                (f) => draft.contact[f].trim() !== '' || fieldErrors[`contact.${f}`],
              )
                ? true
                : undefined
            }
          >
            <summary className="cursor-pointer text-sm font-medium">
              {t('contactMoreSocial')}
            </summary>
            <div className="mt-4 grid gap-5 sm:grid-cols-2">{renderContact(FOLDED_CONTACT)}</div>
          </details>
        </fieldset>

        {/* Address and map */}
        <fieldset id={id('section-location')} tabIndex={-1} className={SECTION}>
          <legend className={SECTION_TITLE}>{t('location')}</legend>
          <div className="mt-4 space-y-5">
            <div className="sm:col-span-2">
              <PlaceSearch
                language={locale}
                onPick={(place) => {
                  setPinMagazine({ governorate: place.governorate, city: place.city })
                  update({
                    googlePlaceId: place.placeId,
                    mapUrl: place.mapUrl,
                    address: place.address,
                    // What Google could not name stays to be chosen or typed.
                    region: place.region ?? '',
                    town: place.town ?? '',
                    townAr: place.townAr ?? '',
                  })
                }}
              />
              <p className={HINT}>{locT('searchHint')}</p>
            </div>
            <Field fieldId={id('address')} error={fieldErrors['address']} title={t('address')}>
              {(props) => (
                <textarea
                  {...props}
                  dir="auto"
                  rows={2}
                  maxLength={300}
                  value={draft.address}
                  onChange={(e) => update({ address: e.target.value })}
                />
              )}
            </Field>
            <WebsiteLocationFields
              idPrefix={id('place')}
              locale={locale}
              region={draft.region}
              town={draft.town}
              onChange={(change) => {
                setPinMagazine(null)
                // A town typed by hand drops Google's Arabic name for the old one.
                update({ ...change, ...(change.town !== undefined ? { townAr: '' } : {}) })
              }}
              errors={{ region: fieldErrors['region'], town: fieldErrors['town'] }}
              note={
                note
                  ? locT(note.noTown ? 'magazineNoteNoTown' : 'magazineNote', {
                      magazine: note.magazine,
                      pin: note.pin,
                    })
                  : null
              }
            />
            <Field
              fieldId={id('mapUrl')}
              error={fieldErrors['mapUrl']}
              title={t('mapUrl')}
              hint={t('mapUrlHint')}
            >
              {(props) => (
                <input
                  {...props}
                  dir="ltr"
                  type="url"
                  inputMode="url"
                  maxLength={2000}
                  value={draft.mapUrl}
                  onChange={(e) => update({ mapUrl: e.target.value, googlePlaceId: '' })}
                />
              )}
            </Field>
          </div>
        </fieldset>

        {/* Visit details (15 December 2026): festival dates, line-up and tickets;
            tour and activity details; seasons. Only what core visitFieldsFor
            names for the kind of place. */}
        {visitFields.length > 0 ? (
          <fieldset id={id('section-visitTitle')} tabIndex={-1} className={SECTION}>
            <legend className={SECTION_TITLE}>{t('visitTitle')}</legend>
            <p className={HINT}>{t(kinds.runsOnDates ? 'visitHintFestival' : 'visitHint')}</p>
            <VisitDetailsFields
              fields={visitFields}
              value={draft.visit}
              onChange={(visit) => update({ visit })}
              fieldErrors={fieldErrors}
              fieldId={id}
            />
          </fieldset>
        ) : null}

        {/* Nightlife (17 December 2026): table types, packages, extras, house rules. */}
        {kinds.nightlife ? (
          <fieldset id={id('section-nlTitle')} tabIndex={-1} className={SECTION}>
            <legend className={SECTION_TITLE}>{t('nlTitle')}</legend>
            <NightlifeSetupFields
              value={draft.nightlife}
              eventNights={draft.visit.eventNights}
              openingHours={draft.openingHours}
              onChange={(nightlife) => update({ nightlife })}
              fieldErrors={fieldErrors}
              fieldId={id}
            />
          </fieldset>
        ) : null}

        {/* What a visitor pays (15 December 2026): one box per kind of price the
            place may state (core guestPricesFor), and free entry for historic
            sites and festivals. A blank box is no price. */}
        {(kinds.guestPrices?.length ?? 0) > 0 || kinds.freeEntry ? (
          <fieldset id={id('section-guestPricesTitle')} tabIndex={-1} className={SECTION}>
            <legend className={SECTION_TITLE}>{t('guestPricesTitle')}</legend>
            <p className={HINT}>{t('guestPricesHint')}</p>
            {(kinds.guestPrices?.length ?? 0) > 0 ? (
              <div className="mt-4 grid gap-5 sm:grid-cols-2">
                {draft.guestPrices.map((row, index) => {
                  const kind = GUEST_PRICE_KINDS.find((k) => k.slug === row.kind)
                  return (
                    <Field
                      key={row.key}
                      fieldId={id(`price-${row.kind}`)}
                      title={t('guestPriceUsd', { label: kind ? label(kind) : row.kind })}
                      {...(priceError && index === 0 ? { error: priceError } : {})}
                    >
                      {(props) => (
                        <input
                          {...props}
                          dir="ltr"
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={row.price}
                          onChange={(e) =>
                            update({
                              guestPrices: draft.guestPrices.map((other) =>
                                other.key === row.key ? { ...other, price: e.target.value } : other,
                              ),
                            })
                          }
                        />
                      )}
                    </Field>
                  )
                })}
              </div>
            ) : null}
            {kinds.freeEntry ? (
              <label className={`${CHECK} mt-4`}>
                <input
                  type="checkbox"
                  checked={draft.freeEntry}
                  onChange={(e) => update({ freeEntry: e.target.checked })}
                />
                {t('freeEntry')}
              </label>
            ) : null}
          </fieldset>
        ) : null}

        {/* Every kind: amenities and payment methods. Price range ($ to $$$$) left the
            form on 15 December 2026: guests never see it (no price band, no price filter). */}
        <div className={SECTION} id={id('section-amenities')} tabIndex={-1}>
          <CheckboxGroup
            groupId={id('amenities')}
            legend={t('amenities')}
            error={fieldErrors.amenities}
            options={AMENITIES.filter(
              // The kind's own list (core amenitiesFor), plus any already saved
              // so it can still be unticked.
              (option) =>
                !kinds.amenities ||
                kinds.amenities.includes(option.slug) ||
                initial.amenities.includes(option.slug),
            ).map((option) => ({
              value: option.slug,
              label: label(option),
              checked: draft.amenities.includes(option.slug),
              onChange: (checked) =>
                update({
                  amenities: checked
                    ? [...draft.amenities, option.slug]
                    : draft.amenities.filter((s) => s !== option.slug),
                }),
            }))}
          />
          {/* Shown to guests only next to the Book button (BookingPanel), so a
              place that can never book has nothing to set here (15 December 2026). */}
          {kinds.canBook !== false ? (
            <CheckboxGroup
              groupId={id('section-payments')}
              legend={t('payments')}
              hint={t('paymentsHint')}
              error={fieldErrors.payments}
              options={PAYMENT_METHODS.map((method) => ({
                value: method,
                label: t(PAYMENT_KEY[method]),
                checked: draft.payments[method],
                onChange: (checked) =>
                  update({ payments: { ...draft.payments, [method]: checked } }),
              }))}
            />
          ) : null}
        </div>

        {/* Hotels: facilities, popular facilities, highlights */}
        {kinds.hotel ? (
          <fieldset id={id('section-facilitiesTitle')} tabIndex={-1} className={SECTION}>
            <legend className={SECTION_TITLE}>{t('facilitiesTitle')}</legend>

            <CheckboxGroup
              groupId={id('facilities')}
              legend={t('facilities')}
              error={fieldErrors.facilities}
              options={HOTEL_FACILITIES.map((option) => ({
                value: option.slug,
                label: label(option),
                checked: draft.facilities.includes(option.slug),
                onChange: () => update(toggleFacility(draft, option.slug)),
              }))}
            />
            <CheckboxGroup
              groupId={id('popular')}
              legend={t('popularFacilities')}
              hint={t('popularHint', { max: MAX_POPULAR_FACILITIES })}
              error={fieldErrors.popularFacilities}
              options={HOTEL_FACILITIES.filter((option) =>
                draft.facilities.includes(option.slug),
              ).map((option) => {
                const on = draft.popularFacilities.includes(option.slug)
                return {
                  value: option.slug,
                  label: label(option),
                  checked: on,
                  disabled: !on && popularFull,
                  onChange: () =>
                    update({
                      popularFacilities: on
                        ? draft.popularFacilities.filter((s) => s !== option.slug)
                        : [...draft.popularFacilities, option.slug],
                    }),
                }
              })}
            />
            <CheckboxGroup
              groupId={id('highlights')}
              legend={t('highlights')}
              hint={t('highlightsHint', { max: MAX_PROPERTY_HIGHLIGHTS })}
              error={fieldErrors.propertyHighlights}
              // Not the ones other lists already ask, unless one is already saved.
              options={PROPERTY_HIGHLIGHTS.filter(
                (option) =>
                  !RETIRED_PROPERTY_HIGHLIGHTS.includes(option.slug) ||
                  initial.propertyHighlights.includes(option.slug),
              ).map((option) => {
                const on = draft.propertyHighlights.includes(option.slug)
                return {
                  value: option.slug,
                  label: label(option),
                  checked: on,
                  disabled: !on && highlightsFull,
                  onChange: () =>
                    update({
                      propertyHighlights: on
                        ? draft.propertyHighlights.filter((s) => s !== option.slug)
                        : [...draft.propertyHighlights, option.slug],
                    }),
                }
              })}
            />
          </fieldset>
        ) : null}

        {/* Guest houses: stay prices, packages, features */}
        {kinds.getaway ? (
          <>
            <fieldset id={id('section-stayTitle')} tabIndex={-1} className={SECTION}>
              <legend className={SECTION_TITLE}>{t('stayTitle')}</legend>
              <p className={HINT}>{t('stayHint')}</p>

              {/* 1. The normal price (10 December 2026: grouped, each with a plain hint). */}
              <div className="mt-4">
                <h3 className={GROUP_TITLE}>{t('stayGroupBase')}</h3>
                <p className={HINT}>{t('stayGroupBaseHint')}</p>
                <div className="mt-4 grid gap-5 sm:grid-cols-2">
                  {(
                    [
                      ['nightlyPrice', 0.01, undefined],
                      ['includedGuests', 1, t('includedGuestsHint')],
                      ['extraGuestFee', 0.01, t('extraGuestFeeHint')],
                      ['maxGuests', 1, t('maxGuestsHint')],
                      ['minNights', 1, undefined],
                    ] as const
                  ).map(([name, step, hint]) => (
                    <Field
                      key={name}
                      fieldId={id(`stay-${name}`)}
                      error={fieldErrors[`stay.${name}`]}
                      title={t(name)}
                      hint={hint}
                    >
                      {(props) => (
                        <input
                          {...props}
                          dir="ltr"
                          type="text"
                          inputMode={step === 1 ? 'numeric' : 'decimal'}
                          autoComplete="off"
                          value={draft.stay[name]}
                          onChange={(e) => setStay({ [name]: e.target.value })}
                        />
                      )}
                    </Field>
                  ))}
                </div>
                <div className="mt-5 grid gap-5 sm:grid-cols-2">
                  <Field
                    fieldId={id('stay-maxNights')}
                    error={fieldErrors['booking.maxNights']}
                    title={t('maxNights')}
                    hint={t('maxNightsHint')}
                  >
                    {(props) => (
                      <input
                        {...props}
                        dir="ltr"
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        value={draft.booking.maxNights}
                        onChange={(e) =>
                          update({ booking: { ...draft.booking, maxNights: e.target.value } })
                        }
                      />
                    )}
                  </Field>
                </div>
                <label className={`${CHECK} mt-3`}>
                  <input
                    type="checkbox"
                    checked={draft.stay.childrenCountAsGuests}
                    onChange={(e) => setStay({ childrenCountAsGuests: e.target.checked })}
                  />
                  {t('childrenCountAsGuests')}
                </label>
              </div>

              {/* 2. Weekends */}
              <div className={GROUP}>
                <h3 className={GROUP_TITLE}>{t('stayGroupWeekend')}</h3>
                <p className={HINT}>{t('weekendPriceHint')}</p>
                <div className="mt-4 sm:max-w-[50%] sm:pe-2.5">
                  <Field
                    fieldId={id('stay-weekendPrice')}
                    error={fieldErrors['stay.weekendPrice']}
                    title={t('weekendPrice')}
                  >
                    {(props) => (
                      <input
                        {...props}
                        dir="ltr"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={draft.stay.weekendPrice}
                        onChange={(e) => setStay({ weekendPrice: e.target.value })}
                      />
                    )}
                  </Field>
                </div>
                {/* Sunday night as a weekend night (14 December 2026). Friday and
                    Saturday always are; the owner only says whether Sunday to
                    Monday is too. Other nights an admin saved are kept. */}
                <label className={`${CHECK} mt-3`}>
                  <input
                    type="checkbox"
                    checked={draft.stay.weekendNights.includes(0)}
                    onChange={(e) =>
                      setStay({
                        weekendNights: e.target.checked
                          ? [0, ...draft.stay.weekendNights.filter((n) => n !== 0)]
                          : draft.stay.weekendNights.filter((n) => n !== 0),
                      })
                    }
                  />
                  {t('weekendSunday')}
                </label>
              </div>

              {/* 3. Seasons */}
              <div className={GROUP}>
                <h3 className={GROUP_TITLE}>{t('stayGroupSeasons')}</h3>
                <p className={HINT}>{t('seasonsHint', { max: MAX_STAY_SEASONS })}</p>
                <ul className="mt-3 space-y-4">
                  {draft.stay.seasons.map((row, index) => (
                    <li
                      key={row.key}
                      className="border-ink-100 grid gap-4 rounded-md border p-4 sm:grid-cols-2"
                    >
                      <div className="sm:col-span-2">
                        <Field
                          fieldId={id(`season-${row.key}-label`)}
                          error={fieldErrors[`stay.seasons.${index}.label`]}
                          title={t('seasonLabel')}
                        >
                          {(props) => (
                            <input
                              {...props}
                              dir="auto"
                              maxLength={60}
                              value={row.label}
                              onChange={(e) => setSeason(index, { label: e.target.value })}
                            />
                          )}
                        </Field>
                      </div>
                      {(
                        [
                          ['startsOn', 'seasonStartsOn'],
                          ['endsOn', 'seasonEndsOn'],
                        ] as const
                      ).map(([name, title]) => (
                        <Field
                          key={name}
                          fieldId={id(`season-${row.key}-${name}`)}
                          error={fieldErrors[`stay.seasons.${index}.${name}`]}
                          title={t(title)}
                        >
                          {(props) => (
                            <input
                              {...props}
                              dir="ltr"
                              type="date"
                              required
                              value={row[name]}
                              onChange={(e) => setSeason(index, { [name]: e.target.value })}
                            />
                          )}
                        </Field>
                      ))}
                      {(
                        [
                          ['nightlyPrice', 'seasonNightlyPrice'],
                          ['weekendPrice', 'seasonWeekendPrice'],
                        ] as const
                      ).map(([name, title]) => (
                        <Field
                          key={name}
                          fieldId={id(`season-${row.key}-${name}`)}
                          error={fieldErrors[`stay.seasons.${index}.${name}`]}
                          title={t(title)}
                        >
                          {(props) => (
                            <input
                              {...props}
                              dir="ltr"
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              required={name === 'nightlyPrice'}
                              value={row[name]}
                              onChange={(e) => setSeason(index, { [name]: e.target.value })}
                            />
                          )}
                        </Field>
                      ))}
                      {seasonSummary(row) ? (
                        <p className="text-ink-700 bg-surface-sunken rounded-md px-3 py-2 text-sm sm:col-span-2">
                          {seasonSummary(row)}
                        </p>
                      ) : null}
                      <div className="flex justify-end sm:col-span-2">
                        <button
                          type="button"
                          className={`${LINK} min-h-[44px] text-sm`}
                          onClick={() =>
                            setStay({ seasons: draft.stay.seasons.filter((_, i) => i !== index) })
                          }
                        >
                          {t('removeSeason')}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
                {draft.stay.seasons.length < MAX_STAY_SEASONS ? (
                  <button
                    type="button"
                    className={`${SECONDARY_BUTTON} mt-4 px-4 py-2 text-xs`}
                    onClick={() =>
                      setStay({
                        seasons: [
                          ...draft.stay.seasons,
                          {
                            key: newKey('season'),
                            id: null,
                            label: '',
                            startsOn: '',
                            endsOn: '',
                            nightlyPrice: '',
                            weekendPrice: '',
                          },
                        ],
                      })
                    }
                  >
                    {t('addSeason')}
                  </button>
                ) : null}
              </div>

              {/* 4. Packages */}
              <div className={GROUP}>
                <h3 className={GROUP_TITLE}>{t('stayGroupPackages')}</h3>
                <p className={HINT}>{t('packagesHint', { max: MAX_STAY_PACKAGES })}</p>
                <ul className="mt-3 space-y-4">
                  {draft.stay.packages.map((row, index) => (
                    <li
                      key={row.key}
                      className="border-ink-100 grid gap-4 rounded-md border p-4 sm:grid-cols-2"
                    >
                      <Field
                        fieldId={id(`package-${row.key}-label`)}
                        error={fieldErrors[`stay.packages.${index}.label`]}
                        title={t('packageLabel')}
                      >
                        {(props) => (
                          <input
                            {...props}
                            dir="auto"
                            required
                            maxLength={120}
                            value={row.label}
                            onChange={(e) => setPackage(index, { label: e.target.value })}
                          />
                        )}
                      </Field>
                      <Field
                        fieldId={id(`package-${row.key}-price`)}
                        error={fieldErrors[`stay.packages.${index}.price`]}
                        title={t('packagePrice')}
                      >
                        {(props) => (
                          <input
                            {...props}
                            dir="ltr"
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            required
                            value={row.price}
                            onChange={(e) => setPackage(index, { price: e.target.value })}
                          />
                        )}
                      </Field>
                      <div className="sm:col-span-2">
                        <Field
                          fieldId={id(`package-${row.key}-description`)}
                          error={fieldErrors[`stay.packages.${index}.description`]}
                          title={t('packageDescription')}
                        >
                          {(props) => (
                            <textarea
                              {...props}
                              dir="auto"
                              rows={2}
                              maxLength={1000}
                              value={row.description}
                              onChange={(e) => setPackage(index, { description: e.target.value })}
                            />
                          )}
                        </Field>
                      </div>
                      <Field
                        fieldId={id(`package-${row.key}-unit`)}
                        error={fieldErrors[`stay.packages.${index}.unit`]}
                        title={t('packageUnit')}
                        hint={t(UNIT_HINT_KEY[row.unit])}
                      >
                        {(props) => (
                          <select
                            {...props}
                            value={row.unit}
                            onChange={(e) =>
                              setPackage(index, { unit: e.target.value as StayPackageUnit })
                            }
                          >
                            {STAY_PACKAGE_UNITS.map((unit) => (
                              <option key={unit} value={unit}>
                                {t(UNIT_KEY[unit])}
                              </option>
                            ))}
                          </select>
                        )}
                      </Field>
                      {/* Rules (10 December 2026), each optional. */}
                      <fieldset className="border-ink-100 rounded-md border p-4 sm:col-span-2">
                        <legend className={`${LABEL} px-1`}>{t('packageRules')}</legend>
                        <p className={HINT}>{t('packageRulesHint')}</p>
                        <div className="mt-3 grid gap-4 sm:grid-cols-2">
                          <Field
                            fieldId={id(`package-${row.key}-nights`)}
                            error={fieldErrors[`stay.packages.${index}.nights`]}
                            title={t('packageNights')}
                          >
                            {(props) => (
                              <input
                                {...props}
                                dir="ltr"
                                type="text"
                                inputMode="numeric"
                                autoComplete="off"
                                placeholder={t('packageAnyNights')}
                                value={row.nights}
                                onChange={(e) => setPackage(index, { nights: e.target.value })}
                              />
                            )}
                          </Field>
                          <Field
                            fieldId={id(`package-${row.key}-arrivalDay`)}
                            error={fieldErrors[`stay.packages.${index}.arrivalDay`]}
                            title={t('packageArrivalDay')}
                          >
                            {(props) => (
                              <select
                                {...props}
                                value={row.arrivalDay}
                                onChange={(e) => setPackage(index, { arrivalDay: e.target.value })}
                              >
                                <option value="">{t('packageAnyDay')}</option>
                                {/* Monday first, as the calendar. */}
                                {[1, 2, 3, 4, 5, 6, 0].map((day) => (
                                  <option key={day} value={String(day)}>
                                    {weekdayName(day, dateLocale(isLocale(locale) ? locale : 'en'))}
                                  </option>
                                ))}
                              </select>
                            )}
                          </Field>
                          {(
                            [
                              ['availableFrom', 'packageFrom'],
                              ['availableTo', 'packageTo'],
                            ] as const
                          ).map(([name, title]) => (
                            <Field
                              key={name}
                              fieldId={id(`package-${row.key}-${name}`)}
                              error={fieldErrors[`stay.packages.${index}.${name}`]}
                              title={t(title)}
                            >
                              {(props) => (
                                <input
                                  {...props}
                                  dir="ltr"
                                  type="date"
                                  value={row[name]}
                                  onChange={(e) => setPackage(index, { [name]: e.target.value })}
                                />
                              )}
                            </Field>
                          ))}
                        </div>
                        <PackageRules
                          rules={packageRuleValues(row)}
                          className="text-ink-700 bg-surface-sunken mt-4 rounded-md px-3 py-2 text-sm"
                        />
                      </fieldset>
                      <div className="flex flex-wrap items-end justify-between gap-3">
                        <label className={CHECK}>
                          <input
                            type="checkbox"
                            checked={row.active}
                            onChange={(e) => setPackage(index, { active: e.target.checked })}
                          />
                          {t('packageActive')}
                        </label>
                        <button
                          type="button"
                          className={`${LINK} min-h-[44px] text-sm`}
                          onClick={() =>
                            setStay({ packages: draft.stay.packages.filter((_, i) => i !== index) })
                          }
                        >
                          {t('removePackage')}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
                {draft.stay.packages.length < MAX_STAY_PACKAGES ? (
                  <button
                    type="button"
                    className={`${SECONDARY_BUTTON} mt-4 px-4 py-2 text-xs`}
                    onClick={() =>
                      setStay({
                        packages: [
                          ...draft.stay.packages,
                          {
                            key: newKey('package'),
                            id: null,
                            label: '',
                            description: '',
                            price: '',
                            unit: 'per-stay',
                            active: true,
                            nights: '',
                            arrivalDay: '',
                            availableFrom: '',
                            availableTo: '',
                          },
                        ],
                      })
                    }
                  >
                    {t('addPackage')}
                  </button>
                ) : null}
              </div>

              {/* 5. Cleaning */}
              <div className={GROUP}>
                <h3 className={GROUP_TITLE}>{t('stayGroupCleaning')}</h3>
                <p className={HINT}>{t('stayGroupCleaningHint')}</p>
                <div className="mt-4 sm:max-w-[50%] sm:pe-2.5">
                  <Field
                    fieldId={id('stay-cleaningFee')}
                    error={fieldErrors['stay.cleaningFee']}
                    title={t('cleaningFee')}
                    hint={t('cleaningFeeHint')}
                  >
                    {(props) => (
                      <input
                        {...props}
                        dir="ltr"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        value={draft.stay.cleaningFee}
                        onChange={(e) => setStay({ cleaningFee: e.target.value })}
                      />
                    )}
                  </Field>
                </div>
                <fieldset className="mt-5">
                  <legend className={LABEL}>{t('cleaningNights')}</legend>
                  <p className={HINT}>{t('cleaningNightsHint')}</p>
                  <div className="mt-2 space-y-1">
                    {CLEANING_NIGHT_OPTIONS.slice(0, STAY_MAX_CLEANING_NIGHTS + 1).map((key, n) => (
                      <label key={key} className="flex min-h-[44px] items-start gap-3 py-1 text-sm">
                        <input
                          type="radio"
                          name={id('stay-cleaningNights')}
                          className="mt-1"
                          checked={draft.stay.cleaningNights === String(n)}
                          onChange={() => setStay({ cleaningNights: String(n) })}
                        />
                        <span>
                          <span className="text-ink-900 font-medium">{t(key)}</span>
                          <span className="text-ink-500 block">{t(`${key}Hint`)}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  {fieldErrors['stay.cleaningNights'] ? (
                    <p className={ERROR_TEXT}>{fieldErrors['stay.cleaningNights']}</p>
                  ) : null}
                </fieldset>
              </div>

              {fieldErrors.stay ? <p className={ERROR_TEXT}>{fieldErrors.stay}</p> : null}

              <StayPricePreview draft={draft.stay} locale={locale} />
            </fieldset>

            <div className={SECTION}>
              <CheckboxGroup
                groupId={id('features')}
                legend={t('featuresTitle')}
                error={fieldErrors.features}
                options={STAY_FEATURES.map((feature) => ({
                  value: feature,
                  label: t(FEATURE_KEY[feature]),
                  checked: draft.features[feature],
                  onChange: (checked) =>
                    update({ features: { ...draft.features, [feature]: checked } }),
                }))}
              />
            </div>
          </>
        ) : null}

        {/* Restaurants: seating areas. No prices. */}
        {kinds.seating ? (
          <fieldset id={id('section-seatingTitle')} tabIndex={-1} className={SECTION}>
            <legend className={SECTION_TITLE}>{t('seatingTitle')}</legend>
            <p className={HINT}>{t('seatingHint', { max: MAX_SEATING_AREAS })}</p>
            <ul className="mt-3 space-y-4">
              {draft.seatingAreas.map((row, index) => (
                <li
                  key={row.key}
                  className="border-ink-100 grid gap-4 rounded-md border p-4 sm:grid-cols-2"
                >
                  <Field
                    fieldId={id(`area-${row.key}-setting`)}
                    error={fieldErrors[`seatingAreas.${index}.setting`]}
                    title={t('setting')}
                  >
                    {(props) => (
                      <select
                        {...props}
                        value={row.setting}
                        onChange={(e) =>
                          setArea(index, {
                            setting: e.target.value === 'outdoor' ? 'outdoor' : 'indoor',
                          })
                        }
                      >
                        <option value="indoor">{t('indoor')}</option>
                        <option value="outdoor">{t('outdoor')}</option>
                      </select>
                    )}
                  </Field>
                  {/* No number of tables (Task 4, 4 December 2026): a restaurant has no
                      capacity. The draft keeps a stored number and sends it back. */}
                  <Field
                    fieldId={id(`area-${row.key}-label`)}
                    error={fieldErrors[`seatingAreas.${index}.label`]}
                    title={t('areaLabel')}
                  >
                    {(props) => (
                      <input
                        {...props}
                        dir="auto"
                        maxLength={80}
                        value={row.label}
                        onChange={(e) => setArea(index, { label: e.target.value })}
                      />
                    )}
                  </Field>
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <label className={CHECK}>
                      <input
                        type="checkbox"
                        checked={row.smoking}
                        onChange={(e) => setArea(index, { smoking: e.target.checked })}
                      />
                      {t('smoking')}
                    </label>
                    <button
                      type="button"
                      className={`${LINK} min-h-[44px] text-sm`}
                      onClick={() =>
                        update({ seatingAreas: draft.seatingAreas.filter((_, i) => i !== index) })
                      }
                    >
                      {t('removeArea')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            {fieldErrors.seatingAreas ? (
              <p className={ERROR_TEXT}>{fieldErrors.seatingAreas}</p>
            ) : null}
            {draft.seatingAreas.length < MAX_SEATING_AREAS ? (
              <button
                type="button"
                className={`${SECONDARY_BUTTON} mt-4 px-4 py-2 text-xs`}
                onClick={() =>
                  update({
                    seatingAreas: [
                      ...draft.seatingAreas,
                      {
                        key: newKey('area'),
                        id: null,
                        setting: 'indoor',
                        smoking: false,
                        tables: '',
                        label: '',
                      },
                    ],
                  })
                }
              >
                {t('addArea')}
              </button>
            ) : null}
          </fieldset>
        ) : null}

        {/* A hotel or guest house (10 December 2026): when guests arrive and
            leave. Empty uses 15:00 and 11:00, the times every stay used before. */}
        {(kinds.hotel || kinds.getaway) && !kinds.seating ? (
          <fieldset id={id('section-checkTimesTitle')} tabIndex={-1} className={SECTION}>
            <legend className={SECTION_TITLE}>{t('checkTimesTitle')}</legend>
            <p className={HINT}>{t('checkTimesHint')}</p>
            <div className="mt-4 grid gap-4 sm:max-w-md sm:grid-cols-2">
              {(
                [
                  ['checkInTime', t('checkInTime')],
                  ['checkOutTime', t('checkOutTime')],
                ] as const
              ).map(([key, title]) => (
                <Field
                  key={key}
                  fieldId={id(key)}
                  title={title}
                  {...(fieldErrors[`booking.${key}`]
                    ? { error: fieldErrors[`booking.${key}`] }
                    : {})}
                >
                  {(props) => (
                    <input
                      {...props}
                      type="time"
                      dir="ltr"
                      step={900}
                      value={draft.booking[key]}
                      onChange={(e) =>
                        update({ booking: { ...draft.booking, [key]: e.target.value } })
                      }
                    />
                  )}
                </Field>
              ))}
            </div>
          </fieldset>
        ) : null}

        {/* A hotel or guest house (Task 12b): the cancellation notice alone.
            A hotel that is also a restaurant has it in the restaurant block. */}
        {(kinds.hotel || kinds.getaway) && !kinds.seating ? (
          <fieldset id={id('section-cancellationTitle')} tabIndex={-1} className={SECTION}>
            <legend className={SECTION_TITLE}>{t('cancellationTitle')}</legend>
            <BookingSettings
              noticeOnly
              enabled={draft.booking.enabled}
              noticeHours={draft.booking.cancellationNoticeHours}
              durationMode={draft.booking.durationMode}
              lastBookingMinutes={draft.booking.lastBookingMinutes}
              leadTimeMinutes={draft.booking.leadTimeMinutes}
              onChange={(next) =>
                update({
                  booking: {
                    ...draft.booking,
                    cancellationNoticeHours: next.cancellationNoticeHours,
                    leadTimeMinutes: next.leadTimeMinutes,
                  },
                })
              }
              {...(fieldErrors['booking.leadTimeMinutes']
                ? { leadError: fieldErrors['booking.leadTimeMinutes'] }
                : {})}
              {...((fieldErrors['booking.cancellationNoticeHours'] ?? fieldErrors.booking)
                ? {
                    error: fieldErrors['booking.cancellationNoticeHours'] ?? fieldErrors.booking!,
                  }
                : {})}
            />
            <BookingLimits
              booking={draft.booking}
              onChange={(next) => update({ booking: next })}
              errors={fieldErrors}
              party={false}
              fieldId={id}
            />
          </fieldset>
        ) : null}

        {/* Opening hours: restaurants, and every place that is not a stay
            (lib/partner-listing-edit editsOpeningHours, 15 December 2026).
            For a restaurant they come before booking, which is refused to
            turn on without them. */}
        {editsOpeningHours(kinds) ? (
          <fieldset id={id('section-hoursTitle')} tabIndex={-1} className={SECTION}>
            <legend className={SECTION_TITLE}>{t('hoursTitle')}</legend>
            {/* Lunch and dinner for a restaurant; morning and evening for the rest. */}
            <p className={HINT}>{t(kinds.seating ? 'hoursHint' : 'hoursHintGeneral')}</p>
            <OpeningHoursEditor
              value={draft.openingHours}
              onChange={(next) => update({ openingHours: next })}
              dir={dir}
              {...(hoursError ? { error: hoursError } : {})}
            />
            {/* When the kitchen and the bar stop serving (22 December 2026):
                information for guests, no part in booking. */}
            {serviceTimeFields.length > 0 ? (
              <div className="border-ink-100 mt-6 border-t pt-6">
                <p className={HINT}>{t('serviceTimesHint')}</p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {serviceTimeFields.map((field) => (
                    <Field
                      key={field}
                      fieldId={id(`visit-${field}`)}
                      title={t(field)}
                      error={fieldErrors[`visit.${field}`]}
                    >
                      {(props) => (
                        <input
                          {...props}
                          dir="ltr"
                          type="text"
                          inputMode="numeric"
                          autoComplete="off"
                          maxLength={5}
                          placeholder={field === 'kitchenClosesAt' ? '22:30' : '01:30'}
                          value={draft.visit[field]}
                          onChange={(e) =>
                            update({ visit: { ...draft.visit, [field]: e.target.value } })
                          }
                        />
                      )}
                    </Field>
                  ))}
                </div>
              </div>
            ) : null}
          </fieldset>
        ) : null}
        {kinds.seating || kinds.nightlife ? (
          <>
            <fieldset id={id('section-bookingTitle')} tabIndex={-1} className={SECTION}>
              <legend className={SECTION_TITLE}>{t('bookingTitle')}</legend>
              <p className={HINT}>{t('bookingHint')}</p>
              <BookingSettings
                enabled={draft.booking.enabled}
                noticeHours={draft.booking.cancellationNoticeHours}
                durationMode={draft.booking.durationMode}
                lastBookingMinutes={draft.booking.lastBookingMinutes}
                leadTimeMinutes={draft.booking.leadTimeMinutes}
                onChange={(next) =>
                  update({
                    booking: {
                      ...draft.booking,
                      enabled: next.enabled,
                      cancellationNoticeHours: next.cancellationNoticeHours,
                      durationMode: next.durationMode,
                      lastBookingMinutes: next.lastBookingMinutes,
                      leadTimeMinutes: next.leadTimeMinutes,
                    },
                  })
                }
                {...(fieldErrors['booking.leadTimeMinutes']
                  ? { leadError: fieldErrors['booking.leadTimeMinutes'] }
                  : {})}
                {...((fieldErrors['booking.cancellationNoticeHours'] ?? fieldErrors.booking)
                  ? {
                      error: fieldErrors['booking.cancellationNoticeHours'] ?? fieldErrors.booking!,
                    }
                  : {})}
              />
              <BookingLimits
                booking={draft.booking}
                onChange={(next) => update({ booking: next })}
                errors={fieldErrors}
                party
                fieldId={id}
              />
            </fieldset>

            {kinds.seating ? (
              <>
                {/* The menu (Task 11): a PDF or a photo, replaced or removed here;
                guests see it as a "View menu" link once saved. */}
                <fieldset id={id('section-menuTitle')} tabIndex={-1} className={SECTION}>
                  <legend className={SECTION_TITLE}>{t('menuTitle')}</legend>
                  <p className={HINT}>{t('menuHint')}</p>
                  <div className="mt-4 space-y-3">
                    {draft.menu ? (
                      <p className="text-ink-900 text-sm" dir="auto">
                        {draft.menu.url ? (
                          <a
                            href={draft.menu.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={LINK}
                          >
                            {draft.menu.name || t('menuCurrent')}
                          </a>
                        ) : (
                          t('menuCurrent')
                        )}
                      </p>
                    ) : (
                      <p className="text-ink-500 text-sm">{t('menuNone')}</p>
                    )}
                    {draft.menu?.id !== initial.menu?.id ? (
                      <p className={NOTICE_INFO} role="status">
                        {t('menuUnsaved')}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap gap-3">
                      <label className={`${SECONDARY_BUTTON} inline-flex cursor-pointer`}>
                        {menuBusy
                          ? t('menuUploading')
                          : draft.menu
                            ? t('menuReplace')
                            : t('menuUpload')}
                        <input
                          type="file"
                          id={id('menu')}
                          accept={MENU_ACCEPT}
                          className="sr-only"
                          disabled={menuBusy}
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            if (file) void uploadMenu(file)
                            e.target.value = ''
                          }}
                        />
                      </label>
                      {draft.menu ? (
                        <button
                          type="button"
                          className={SECONDARY_BUTTON}
                          disabled={menuBusy}
                          onClick={() => {
                            setMenuError(null)
                            update({ menu: null })
                          }}
                        >
                          {t('menuRemove')}
                        </button>
                      ) : null}
                    </div>
                    {menuError || fieldErrors.menu ? (
                      <p className={ERROR_TEXT} role="alert">
                        {menuError ?? fieldErrors.menu}
                      </p>
                    ) : null}
                  </div>
                </fieldset>
              </>
            ) : null}
          </>
        ) : null}
      </form>
    </section>
  )
}

/**
 * The group sizes a restaurant takes and how far ahead guests may book (9
 * December 2026). A hotel or guest house gets the days ahead only. Plain whole
 * numbers; the patch builder and the server guard check the ranges.
 */
function BookingLimits({
  booking,
  onChange,
  errors,
  party,
  fieldId,
}: {
  booking: BookingDraft
  onChange: (next: BookingDraft) => void
  errors: Record<string, string>
  party: boolean
  fieldId: (name: string) => string
}) {
  const t = useTranslations('partnerDetails')
  const read = (raw: string): number | null => {
    const trimmed = raw.trim()
    if (trimmed === '') return null
    const n = Number(trimmed)
    return Number.isFinite(n) ? n : null
  }
  const numberInput = (key: 'minPartySize' | 'maxPartySize' | 'maxAdvanceDays', max: number) =>
    function NumberInput(props: {
      id: string
      className: string
      'aria-describedby'?: string
      'aria-invalid'?: boolean
    }) {
      return (
        <input
          {...props}
          type="number"
          inputMode="numeric"
          dir="ltr"
          min={1}
          max={max}
          step={1}
          autoComplete="off"
          value={booking[key] ?? ''}
          onChange={(e) => onChange({ ...booking, [key]: read(e.target.value) })}
        />
      )
    }
  return (
    <div className="mt-5 space-y-5">
      {party ? (
        <div>
          <div className="grid gap-4 sm:max-w-md sm:grid-cols-2">
            <Field
              fieldId={fieldId('party-min')}
              title={t('partyMin')}
              {...(errors['booking.minPartySize'] ? { error: errors['booking.minPartySize'] } : {})}
            >
              {numberInput('minPartySize', 100)}
            </Field>
            <Field
              fieldId={fieldId('party-max')}
              title={t('partyMax')}
              {...(errors['booking.maxPartySize'] ? { error: errors['booking.maxPartySize'] } : {})}
            >
              {numberInput('maxPartySize', 100)}
            </Field>
          </div>
          <p className={HINT}>{t('partyHint')}</p>
        </div>
      ) : null}
      <div className="sm:max-w-xs">
        <Field
          fieldId={fieldId('advance')}
          title={t('advanceDays')}
          hint={t('advanceHint')}
          {...(errors['booking.maxAdvanceDays'] ? { error: errors['booking.maxAdvanceDays'] } : {})}
        >
          {numberInput('maxAdvanceDays', 730)}
        </Field>
      </div>
    </div>
  )
}
