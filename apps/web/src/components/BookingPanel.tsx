import { getTranslations } from 'next-intl/server'
import { dataLocale, type Locale } from '@vardenia/i18n'
import { resolveRules, type BookingRules } from '../lib/availability'
import { cancelNoticeFor, isWholePropertyStay } from '@vardenia/core'
import { bookingFormModel } from '../lib/booking-form'
import { BookingForm } from './BookingForm'
import { NightlifeBooking } from './booking/NightlifeBooking'
import type { NightlifePublic } from '../lib/nightlife-config'
import type { BookingExtrasConfig } from '../lib/listing-public'

/**
 * Where the booking form sits on a listing, and whether it appears at all.
 *
 * A server component so that the decision - does this place take bookings, and
 * what shape is the form - happens once during prerendering rather than in every
 * reader's browser. Only the form itself is client-side, and only because it has
 * to hold what the reader is typing.
 *
 * Renders nothing when bookings are off. Not a disabled form, not "bookings
 * coming soon": most listings will never take bookings through us, and a
 * permanently greyed-out form on all of them advertises an absence. The reader
 * of a listing with no booking simply sees a listing.
 */
/** How a guest can pay the venue, as ticked in the admin. See Businesses `payments`. */
export interface PaymentsAccepted {
  cash?: boolean | null
  card?: boolean | null
  whish?: boolean | null
  omt?: boolean | null
}

export async function BookingPanel({
  businessId,
  rules,
  locale,
  venue,
  payments,
  answerHours,
  roomsOnPage = false,
  extras = null,
  restaurant = false,
  subcategories = [],
  nightlife = null,
}: {
  businessId: number
  rules: BookingRules | null | undefined
  locale: Locale
  /** The listing's name, for the promises under the form. */
  venue: string
  payments?: PaymentsAccepted | null
  /** The typical wait for an answer, in hours; null when not known well enough. */
  answerHours?: number | null
  /** A hotel with room types: rooms are booked from the list on the page. */
  roomsOnPage?: boolean
  /** Seating areas (restaurant) or packages and the total (guest house). */
  extras?: BookingExtrasConfig | null
  /**
   * A restaurant (core isRestaurantListing, Task 4): the form asks for a day
   * and a time only, and the server works out how long the table is held.
   */
  restaurant?: boolean
  /**
   * The listing's kinds, for a hotel's or guest house's cancellation notice
   * (Task 12b, core cancelNoticeFor). Absent: no notice but a restaurant's.
   */
  subcategories?: readonly string[]
  /**
   * A nightlife venue's choices (17 December 2026): when given, the four-step
   * nightlife form replaces the plain one. Absent for every other kind.
   */
  nightlife?: NightlifePublic | null
}) {
  /**
   * `enabled` is read through `resolveRules` rather than off the raw group,
   * because that function is where "missing means off" is decided. Checking
   * `rules?.enabled` here would be a second opinion on the same question, and
   * the two would eventually disagree about a listing whose group is half
   * filled in.
   */
  if (!resolveRules(rules).enabled) return null

  const t = await getTranslations('booking')

  if (roomsOnPage) {
    const tr = await getTranslations('rooms')
    // A hotel's cancellation notice (Task 12b): rooms are booked from the list
    // below, so the rule is stated here, under the link to them.
    const roomNotice = cancelNoticeFor({
      subcategories,
      noticeHours: (rules as { cancellationNoticeHours?: unknown } | null | undefined)
        ?.cancellationNoticeHours,
    })
    return (
      <section
        id="book"
        className="vd-booking-panel border-ink-100 bg-surface-raised rounded-md border p-6 md:p-8"
      >
        <h2 className="font-display text-ink-900 text-2xl">{tr('panelTitle')}</h2>
        <p className="text-ink-700 mt-3 text-sm">{tr('panelBody')}</p>
        <a
          href="#rooms"
          className="bg-cedar-900 text-surface-base mt-5 inline-flex min-h-[44px] items-center rounded-md px-5 text-sm font-semibold"
        >
          {tr('panelLink')}
        </a>
        {roomNotice !== null ? (
          <p className="text-ink-700 mt-4 text-sm leading-relaxed">
            {t('cancelNoticeRuleStay', { hours: roomNotice })}
          </p>
        ) : null}
      </section>
    )
  }

  /**
   * Built here, and therefore built at prerender time.
   *
   * `earliestDate` and `latestDate` come from today's date in Beirut, so on a
   * page that has sat in the cache overnight they are yesterday's answer until
   * the first visitor triggers a revalidation.
   *
   * Left that way on purpose. They set the bounds of a date picker, not the
   * rules: `checkAvailability` refuses a past or too-soon booking whatever the
   * form allowed, and says so in a sentence. Correcting them in the browser
   * costs an effect and a second render to stop somebody clicking a day they
   * would immediately be told about anyway.
   */
  const model = bookingFormModel(rules, undefined, {
    restaurant: restaurant || nightlife !== null,
    subcategories,
  })

  // Shown under the form when set. Read off the same rules the form uses, at the
  // page's locale, so it is the Arabic policy on an Arabic page.
  const cancellationPolicy =
    typeof rules?.cancellationPolicy === 'string' ? rules.cancellationPolicy.trim() : ''

  /*
   * What a guest can count on, said where they decide.
   *
   * Every one is true by construction, not by hope: Vardenia never takes
   * payment, so booking is free and the venue is paid directly; every booking
   * is a request the venue confirms (no instant booking, 8 December 2026);
   * and reviews can only be written after a booking that happened
   * (see review-service). The payment line appears only when the venue's
   * methods are known, because "cards accepted" guessed wrong is worse than
   * saying nothing.
   */
  const methods = [
    payments?.cash ? t('payCash') : null,
    payments?.card ? t('payCard') : null,
    payments?.whish ? 'Whish' : null,
    payments?.omt ? 'OMT' : null,
  ].filter((method): method is string => Boolean(method))
  const methodList =
    methods.length > 0
      ? new Intl.ListFormat(dataLocale(locale), { style: 'long', type: 'conjunction' }).format(
          methods,
        )
      : null

  /*
   * Square, and it sets no margin of its own.
   *
   * The rounded corners went with the old palette - the design draws every
   * panel as a plain rectangle with a hairline. The margin went because this is
   * now placed by the listing page rather than stacked under the description,
   * and a component carrying its own top margin cannot be put in a sidebar
   * without fighting it.
   */
  return (
    <>
      <section className="vd-booking-panel border-ink-100 bg-surface-raised rounded-md border p-6 md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-ink-900 text-2xl">
            {model.mode === 'nights' ? t('headingStay') : t('heading')}
          </h2>
          {/* The duration tag (restaurant booking B3, 9 December 2026): how long
              the table is held, seen before the form is opened. The sentence in
              the form and the emails says the same at length. */}
          {model.durationTag ? (
            <span
              data-duration-tag={model.durationTag}
              title={t(model.durationTag === 'open' ? 'heldForOpen' : 'heldFor2h')}
              className="border-ink-100 text-ink-700 inline-flex h-7 items-center rounded-full border px-3 text-xs"
            >
              {t(model.durationTag === 'open' ? 'durationTagOpen' : 'durationTag2h')}
            </span>
          ) : null}
        </div>

        <div className="mt-6">
          {nightlife ? (
            <NightlifeBooking
              businessId={businessId}
              model={model}
              locale={locale}
              nightlife={nightlife}
            />
          ) : (
            <BookingForm
              businessId={businessId}
              model={model}
              locale={locale}
              extras={extras}
              wholeProperty={isWholePropertyStay(subcategories)}
            />
          )}
        </div>
      </section>

      {/* The promises and the cancellation policy stand on their own under the
        box (designer, 1 Dec 2026). */}
      <div className="vd-booking-promises mt-5 space-y-5 px-1">
        <ul className="text-ink-700 space-y-2 text-sm">
          <li className="flex gap-2">
            <span aria-hidden className="text-gold-700">
              ✓
            </span>
            <span>
              {t('promisePay', { venue })}
              {methodList ? ` ${t('promisePayWith', { methods: methodList })}` : ''}
            </span>
          </li>
          <li className="flex gap-2">
            <span aria-hidden className="text-gold-700">
              ✓
            </span>
            <span>
              {answerHours
                ? t('promiseConfirmWithin', { venue, hours: answerHours })
                : t('promiseConfirm', { venue })}
            </span>
          </li>
          <li className="flex gap-2">
            <span aria-hidden className="text-gold-700">
              ✓
            </span>
            <span>{t('promiseReviews')}</span>
          </li>
        </ul>

        {/* The cancellation notice (Task 7; hotels and guest houses since Task
          12b, worded as a stay) is the enforced rule, so it is stated here
          too, above the listing's own policy text. */}
        {cancellationPolicy || model.cancelNoticeHours ? (
          <div className="border-ink-100 border-t pt-4">
            <h3 className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.16em]">
              {t('cancellationPolicy')}
            </h3>
            {model.cancelNoticeHours ? (
              <p className="text-ink-700 mt-2 text-sm leading-relaxed">
                {t(
                  model.cancelNoticeWording === 'stay'
                    ? 'cancelNoticeRuleStay'
                    : 'cancelNoticeRule',
                  { hours: model.cancelNoticeHours },
                )}
              </p>
            ) : null}
            {cancellationPolicy ? (
              <p
                dir="auto"
                className="text-ink-700 mt-2 whitespace-pre-line text-sm leading-relaxed"
              >
                {cancellationPolicy}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  )
}
