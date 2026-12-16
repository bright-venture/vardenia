import { getTranslations } from 'next-intl/server'
import { GUEST_PRICE_KINDS, canBeFreeEntry, guestPricesFor } from '@vardenia/core/attributes'
import {
  formatUsd,
  type SeatingAreaKey,
  type StayFeature,
  type StayPackageUnit,
} from '@vardenia/core'
import type { Locale } from '@vardenia/i18n'
import { beirutDate, dateLocale } from '../../lib/beirut'
import { visitView } from '../../lib/visit-public'
import { activityLevelLabel, activityTypeLabel, governorateLabel } from '../../lib/labels'
import { weekendNightsWords } from '../../lib/weekend-nights'
import { PackageRules } from './PackageRules'
import {
  contactLinks,
  hotelFacilitiesView,
  seatingAreaViews,
  stayFactsView,
} from '../../lib/listing-public'

/**
 * What a listing says beyond its description since Tasks 2 to 8: contact
 * links, hotel facilities, a guest house's stay and features, a restaurant's
 * seating areas. One server component, mounted once on the listing page, that
 * draws each block only when its field has something in it; a listing with
 * none of them renders nothing at all.
 *
 * Plain on purpose: the page's own heading and chip styles, nothing new.
 * Prices are the owner's own, in USD (formatUsd), kept left to right inside
 * Arabic text.
 */

type Doc = {
  subcategories?: unknown
  contact?: unknown
  facilities?: unknown
  popularFacilities?: unknown
  propertyHighlights?: unknown
  stay?: unknown
  features?: unknown
  seatingAreas?: unknown
  guestPrices?: unknown
  freeEntry?: unknown
  visit?: unknown
}

/**
 * What a visitor pays (15 December 2026): the listing's guest prices in the
 * core GUEST_PRICE_KINDS order, only the kinds its kind of place may state
 * (a price left from an earlier kind stays hidden).
 */
function guestPricesView(listing: Doc, locale: Locale) {
  const subcategories = Array.isArray(listing.subcategories)
    ? listing.subcategories.map((s) => (typeof s === 'string' ? s : ''))
    : []
  const allowed = guestPricesFor(subcategories)
  const saved = Array.isArray(listing.guestPrices) ? listing.guestPrices : []
  const rows = GUEST_PRICE_KINDS.filter((kind) => allowed.includes(kind.slug)).flatMap((kind) => {
    const row = saved.find(
      (r): r is { kind: string; price: number } =>
        typeof r === 'object' && r !== null && (r as { kind?: unknown }).kind === kind.slug,
    )
    return row && typeof row.price === 'number' && row.price > 0
      ? [{ label: locale === 'ar' ? kind.ar : kind.en, price: row.price }]
      : []
  })
  const free = listing.freeEntry === true && canBeFreeEntry(subcategories)
  return rows.length > 0 || free ? { rows, free } : null
}

const HEADING = 'text-ink-500 font-mono text-[11px] uppercase tracking-[0.16em]'
const CHIP = 'border-ink-100 text-ink-700 border rounded-md px-3 py-1.5 text-xs'

const FEATURE_KEY: Record<StayFeature, string> = {
  musicAllowed: 'featureMusicAllowed',
  eventsHosted: 'featureEventsHosted',
  partiesAllowed: 'featurePartiesAllowed',
  gardenAccess: 'featureGardenAccess',
  barbecue: 'featureBarbecue',
  pool: 'featurePool',
}

const UNIT_KEY: Record<StayPackageUnit, string> = {
  'per-night': 'unitPerNight',
  'per-stay': 'unitPerStay',
  'per-person-per-night': 'unitPerPersonPerNight',
}

const AREA_KEY: Record<SeatingAreaKey, string> = {
  indoor: 'areaIndoor',
  'indoor-smoking': 'areaIndoorSmoking',
  outdoor: 'areaOutdoor',
  'outdoor-smoking': 'areaOutdoorSmoking',
}

export async function ListingExtras({ listing, locale }: { listing: Doc; locale: Locale }) {
  const links = contactLinks(listing.contact)
  const facilities = hotelFacilitiesView(listing, locale)
  const stay = stayFactsView(listing)
  const areas = seatingAreaViews(listing)
  const prices = guestPricesView(listing, locale)
  const visit = visitView(listing, beirutDate())
  if (links.length === 0 && !facilities && !stay && areas.length === 0 && !prices && !visit) {
    return null
  }

  const t = await getTranslations('listingExtras')
  // The owner's weekend nights, in words (14 December 2026).
  const weekendDays = weekendNightsWords(stay?.weekendNights ?? null, dateLocale(locale))
  // A price is a number and a symbol: isolated left to right so it keeps its
  // shape inside Arabic text (a bidi isolate, not markup, so it fits a message).
  const price = (value: number) => `\u2066${formatUsd(value)}\u2069`
  // A season's first and last night, e.g. "15 January 2027".
  const day = (iso: string) =>
    new Intl.DateTimeFormat(dateLocale(locale), {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${iso}T00:00:00Z`))

  const intlLocale = dateLocale(locale)
  const weekday = (key: string) =>
    new Intl.DateTimeFormat(intlLocale, { weekday: 'long', timeZone: 'UTC' }).format(
      new Date(
        Date.UTC(2024, 0, 1 + ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(key)),
      ),
    )
  const monthName = (month: number) =>
    new Intl.DateTimeFormat(intlLocale, { month: 'long', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2024, month - 1, 1)),
    )
  const languageNames = new Intl.DisplayNames([intlLocale], { type: 'language' })
  const visitFacts = visit
    ? [
        visit.serviceType ? { label: t('visitService'), value: visit.serviceType } : null,
        visit.areaServed.length > 0
          ? {
              label: t('visitAreaServed'),
              value: new Intl.ListFormat(intlLocale, { type: 'conjunction' }).format(
                visit.areaServed.map((slug) => governorateLabel(slug, locale)),
              ),
            }
          : null,
        visit.season
          ? {
              label: t('visitSeason'),
              value: t('visitSeasonRange', {
                from: monthName(visit.season.from),
                to: monthName(visit.season.to),
              }),
            }
          : null,
        visit.meetingPoint ? { label: t('visitMeetingPoint'), value: visit.meetingPoint } : null,
        visit.durationHours !== null
          ? { label: t('visitDuration'), value: t('visitHours', { hours: visit.durationHours }) }
          : null,
        visit.maxGroupSize !== null
          ? { label: t('visitGroup'), value: t('visitGroupUpTo', { count: visit.maxGroupSize }) }
          : null,
        visit.minAge !== null
          ? { label: t('visitMinAge'), value: t('visitAgesFrom', { age: visit.minAge }) }
          : null,
        visit.languages.length > 0
          ? {
              label: t('visitLanguages'),
              value: new Intl.ListFormat(intlLocale, { type: 'conjunction' }).format(
                visit.languages.map((code) => languageNames.of(code) ?? code),
              ),
            }
          : null,
      ].filter((fact): fact is { label: string; value: string } => fact !== null)
    : []

  return (
    <div>
      {visit ? (
        <section className="mt-12" aria-labelledby="listing-visit">
          <h2 id="listing-visit" className={HEADING}>
            {t('visitTitle')}
          </h2>
          {visit.activityOffers.length > 0 ? (
            <div className="mt-4">
              <p className="text-ink-500 text-xs">{t('visitOffers')}</p>
              <ul className="mt-1.5 space-y-3 text-sm">
                {visit.activityOffers.map((offer, index) => {
                  const details = [
                    offer.activityType ? activityTypeLabel(offer.activityType, locale) : null,
                    offer.durationHours !== null
                      ? t('visitHours', { hours: offer.durationHours })
                      : null,
                    offer.level ? activityLevelLabel(offer.level, locale) : null,
                    offer.minAge !== null ? t('visitAgesFrom', { age: offer.minAge }) : null,
                  ].filter((part): part is string => part !== null)
                  return (
                    <li
                      key={`${offer.name}-${index}`}
                      className="border-ink-100 rounded-md border px-4 py-3"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <span dir="auto" className="text-ink-900 font-medium">
                          {offer.name}
                        </span>
                        <span className="text-ink-900 font-medium">
                          {t('visitOfferPrice', { price: price(offer.price) })}
                        </span>
                      </div>
                      {details.length > 0 || offer.childPrice !== null ? (
                        <p className="text-ink-700 mt-1 text-xs">
                          {[
                            ...details,
                            ...(offer.childPrice !== null
                              ? [t('visitOfferChild', { price: price(offer.childPrice) })]
                              : []),
                          ].join(' · ')}
                        </p>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : null}
          {visit.editions.length > 0 ? (
            <div className="mt-4">
              <p className="text-ink-500 text-xs">
                {visit.lastEditionOnly ? t('visitLastEdition') : t('visitDates')}
              </p>
              <ul className="text-ink-900 mt-1.5 space-y-1 text-sm">
                {visit.editions.map((row) => (
                  <li key={row.startsOn}>
                    {row.startsOn === row.endsOn
                      ? day(row.startsOn)
                      : t('visitDateRange', { from: day(row.startsOn), to: day(row.endsOn) })}
                    {row.now ? (
                      <span className="text-state-success ms-2 font-medium">{t('visitOnNow')}</span>
                    ) : null}
                    {row.tickets.length > 0 ? (
                      <ul className="text-ink-700 mt-1 space-y-0.5">
                        {row.tickets.map((ticket) => (
                          <li key={ticket.name}>
                            {ticket.name}:{' '}
                            <span className="text-ink-900 font-medium">{price(ticket.price)}</span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {row.lineup ? (
                      <span dir="auto" className="text-ink-700 block whitespace-pre-line">
                        {row.lineup}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {visit.eventNights.length > 0 ? (
            <div className="mt-4">
              <p className="text-ink-500 text-xs">{t('visitEventNights')}</p>
              <ul className="text-ink-900 mt-1.5 space-y-2 text-sm">
                {visit.eventNights.map((night) => (
                  <li key={`${night.name}-${night.day ?? night.date}`}>
                    <span className="font-medium">{night.name}</span>
                    {': '}
                    {night.day ? t('visitEveryDay', { day: weekday(night.day) }) : day(night.date!)}
                    {night.details ? (
                      <span dir="auto" className="text-ink-700 block">
                        {night.details}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {visit.departures.length > 0 ? (
            <div className="mt-4">
              <p className="text-ink-500 text-xs">{t('visitDepartures')}</p>
              <ul className="text-ink-900 mt-1.5 space-y-1 text-sm">
                {visit.departures.map((row) => (
                  <li key={row.day}>
                    {weekday(row.day)}: <span dir="ltr">{row.times.join(', ')}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {visitFacts.length > 0 ? (
            <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {visitFacts.map((fact) => (
                <div key={fact.label}>
                  <dt className="text-ink-500 text-xs">{fact.label}</dt>
                  <dd className="text-ink-900 mt-0.5">{fact.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {visit.included ? (
            <div className="mt-4">
              <p className="text-ink-500 text-xs">{t('visitIncluded')}</p>
              <p dir="auto" className="text-ink-900 mt-1.5 whitespace-pre-line text-sm">
                {visit.included}
              </p>
            </div>
          ) : null}
          {visit.lineup ? (
            <div className="mt-4">
              <p className="text-ink-500 text-xs">{t('visitLineup')}</p>
              <p dir="auto" className="text-ink-900 mt-1.5 whitespace-pre-line text-sm">
                {visit.lineup}
              </p>
            </div>
          ) : null}
          {visit.ticketUrl ? (
            <a
              href={visit.ticketUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="border-ink-100 text-ink-900 hover:bg-surface-raised focus-visible:ring-gold-300 mt-5 inline-flex min-h-[44px] items-center rounded-md border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2"
            >
              {t('visitTickets')}
            </a>
          ) : null}
        </section>
      ) : null}
      {prices ? (
        <section className="mt-12" aria-labelledby="listing-prices">
          <h2 id="listing-prices" className={HEADING}>
            {t('pricesTitle')}
          </h2>
          <ul className="text-ink-700 mt-4 space-y-1.5 text-sm">
            {prices.free ? <li className="text-ink-900 font-medium">{t('freeEntry')}</li> : null}
            {prices.rows.map((row) => (
              <li key={row.label}>
                {row.label}: <span className="text-ink-900 font-medium">{price(row.price)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {links.length > 0 ? (
        <section className="mt-12" aria-labelledby="listing-contact">
          <h2 id="listing-contact" className={HEADING}>
            {t('contactTitle')}
          </h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {links.map((link) => {
              const isSocial = !['phone', 'whatsapp', 'email'].includes(link.field)
              return (
                <li key={link.field}>
                  <a
                    href={link.href}
                    {...(link.href.startsWith('https://')
                      ? { target: '_blank', rel: 'noopener noreferrer' }
                      : {})}
                    className="border-ink-100 text-ink-900 hover:bg-surface-raised focus-visible:ring-gold-300 inline-flex min-h-[44px] items-center gap-2 rounded-md border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2"
                  >
                    <span className="text-ink-500 text-xs">{t(link.field)}</span>
                    {isSocial ? null : (
                      <span dir="ltr" className="tabular-nums">
                        {link.text}
                      </span>
                    )}
                  </a>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      {facilities ? (
        <section className="mt-12" aria-labelledby="listing-facilities">
          {facilities.highlights.length > 0 ? (
            <div>
              <h2 id="listing-facilities" className={HEADING}>
                {t('highlightsTitle')}
              </h2>
              <ul className="mt-4 flex flex-wrap gap-2">
                {facilities.highlights.map((label) => (
                  <li key={label} className={`${CHIP} text-ink-900 font-medium`}>
                    {label}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {facilities.popular.length > 0 ? (
            <div className={facilities.highlights.length > 0 ? 'mt-8' : undefined}>
              {facilities.highlights.length > 0 ? (
                <h3 className={HEADING}>{t('popularTitle')}</h3>
              ) : (
                <h2 id="listing-facilities" className={HEADING}>
                  {t('popularTitle')}
                </h2>
              )}
              <ul className="mt-4 flex flex-wrap gap-2">
                {facilities.popular.map((label) => (
                  <li key={label} className={CHIP}>
                    {label}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {facilities.others.length > 0 ? (
            <div
              className={
                facilities.highlights.length + facilities.popular.length > 0 ? 'mt-8' : undefined
              }
            >
              {facilities.highlights.length + facilities.popular.length > 0 ? (
                <h3 className={HEADING}>{t('facilitiesTitle')}</h3>
              ) : (
                <h2 id="listing-facilities" className={HEADING}>
                  {t('facilitiesTitle')}
                </h2>
              )}
              <ul className="mt-4 flex flex-wrap gap-2">
                {facilities.others.map((label) => (
                  <li key={label} className={CHIP}>
                    {label}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {stay ? (
        <section className="mt-12" aria-labelledby="listing-stay">
          <h2 id="listing-stay" className={HEADING}>
            {t('stayTitle')}
          </h2>
          <ul className="text-ink-700 mt-4 space-y-1.5 text-sm">
            {stay.nightlyPrice !== null ? (
              <li className="text-ink-900 font-medium">
                {t('pricePerNight', { price: price(stay.nightlyPrice) })}
              </li>
            ) : null}
            {stay.weekendPrice !== null ? (
              <li className="text-ink-900 font-medium">
                {t('weekendPricePerNight', { price: price(stay.weekendPrice), days: weekendDays })}
              </li>
            ) : null}
            {stay.includedGuests !== null ? (
              <li>{t('includedGuests', { count: stay.includedGuests })}</li>
            ) : null}
            {stay.extraGuestFee !== null ? (
              <li>{t('extraGuest', { price: price(stay.extraGuestFee) })}</li>
            ) : null}
            {stay.maxGuests !== null ? <li>{t('maxGuests', { count: stay.maxGuests })}</li> : null}
            {stay.minNights !== null ? <li>{t('minStay', { count: stay.minNights })}</li> : null}
            {!stay.childrenCountAsGuests ? <li>{t('childrenNotCounted')}</li> : null}
            {stay.cleaningFee !== null ? (
              <li>{t('cleaningFee', { price: price(stay.cleaningFee) })}</li>
            ) : null}
            {stay.cleaningNights > 0 ? (
              <li>{t('cleaningNights', { count: stay.cleaningNights })}</li>
            ) : null}
          </ul>

          {stay.seasons.length > 0 ? (
            <div className="mt-8">
              <h3 className={HEADING}>{t('seasonsTitle')}</h3>
              <ul className="border-ink-100 divide-ink-100 mt-4 divide-y border-y">
                {stay.seasons.map((season) => (
                  <li key={season.id} className="py-4">
                    {season.label ? (
                      <p dir="auto" className="text-ink-900 text-sm font-medium">
                        {season.label}
                      </p>
                    ) : null}
                    <p className="text-ink-700 mt-1 text-sm">
                      {t('seasonDates', { from: day(season.startsOn), to: day(season.endsOn) })}
                    </p>
                    <p className="text-ink-700 mt-1 text-sm">
                      {t('pricePerNight', { price: price(season.nightlyPrice) })}
                      {season.weekendPrice !== null
                        ? ` · ${t('weekendPricePerNight', { price: price(season.weekendPrice), days: weekendDays })}`
                        : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {stay.packages.length > 0 ? (
            <div className="mt-8">
              <h3 className={HEADING}>{t('packagesTitle')}</h3>
              <ul className="border-ink-100 divide-ink-100 mt-4 divide-y border-y">
                {stay.packages.map((pack) => (
                  <li key={pack.id} className="py-4">
                    <p dir="auto" className="text-ink-900 text-sm font-medium">
                      {pack.label}
                    </p>
                    <p className="text-ink-700 mt-1 text-sm">
                      {t('packagePrice', {
                        price: price(pack.price),
                        unit: t(UNIT_KEY[pack.unit]),
                      })}
                    </p>
                    <PackageRules rules={pack} className="text-ink-700 mt-1 text-sm font-medium" />
                    {pack.description ? (
                      <p dir="auto" className="text-ink-500 mt-1 text-sm">
                        {pack.description}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {stay.features.length > 0 ? (
            <div className="mt-8">
              <h3 className={HEADING}>{t('featuresTitle')}</h3>
              <ul className="mt-4 flex flex-wrap gap-2">
                {stay.features.map((feature) => (
                  <li key={feature} className={CHIP}>
                    {t(FEATURE_KEY[feature])}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {areas.length > 0 ? (
        <section className="mt-12" aria-labelledby="listing-seating">
          <h2 id="listing-seating" className={HEADING}>
            {t('seatingTitle')}
          </h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {areas.map((area) => (
              <li key={area.key} className={CHIP} dir="auto">
                {area.label ? `${area.label} · ` : ''}
                {t(AREA_KEY[area.kind])}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
