'use client'

import { RegistrationInvite } from './RegistrationInvite'
import { useId, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslations } from 'next-intl'
import { dataLocale, type Locale } from '@vardenia/i18n'
import { useBookingReturn } from './useBookingReturn'
import { Link } from '../i18n/routing'
import { BookingReceipt } from './booking/BookingReceipt'
import { BookingExtras, PackagePicker, type BookingExtrasValue } from './booking/BookingExtras'
import { StayCalendar } from './booking/StayCalendar'
import type { BookingExtrasConfig } from '../lib/listing-public'
import { trackEvent } from '../lib/analytics'
import { sessionAudience } from '../lib/session-hint'
import {
  bookingRequestTimes,
  durationLabel,
  newAttemptId,
  RESTAURANT_PREVIEW_MINUTES,
  tableTimeNote,
  toInterval,
  type BookingFormModel,
} from '../lib/booking-form'
import { parseTrip, prefillFromTrip } from '../lib/trip'
import {
  firstPackageArrival,
  packageAllowsArrival,
  stayNightOptions,
  stayPartyOptions,
} from '../lib/stay-choices'
import { reportClientError } from '../lib/report-client'
import {
  ERROR_TEXT,
  HINT,
  INPUT,
  INPUT_ERROR,
  LABEL,
  LINK,
  NOTICE_ERROR,
  NOTICE_INFO,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
} from './formStyles'
import { cancelNoticeKeys } from '../lib/cancel-notice-keys'

/**
 * The form a reader fills in to book.
 *
 * The one place on the public site that writes to the database, which is why
 * almost none of the thinking is in here. Shape comes from `bookingFormModel`,
 * times are built by `toInterval` against Beirut's clock, and the decision is
 * `/booking/request`'s. This assembles inputs and renders what comes back.
 *
 * # It never says "available"
 *
 * There is no "check availability" step, deliberately. `/booking/availability`
 * exists and is honest about what it is - "worth submitting", never "held for
 * you" - but a green tick in a form is read as a reservation. Two people looking
 * at the last table would both see it, and one of them would then be refused
 * after being told it was free. Submitting is the only thing that reserves
 * anything, so submitting is the only thing offered.
 *
 * # Refusals arrive as prose
 *
 * The endpoint returns a sentence, already in the right language, for every
 * refusal it knows - fully booked, closed then, needs more notice. This renders
 * it rather than mapping reason codes to its own copy, because two sets of
 * wording for one condition drift apart and the customer reads whichever one
 * happens to be stale.
 *
 * # Booking requires an account, and the page still cannot read the session
 *
 * A booking used to be open to anyone with an email address. It is not any
 * more: deposits are coming, and taking money against an address nobody has
 * confirmed leaves no party to refund or charge. `/booking/request` now refuses
 * without a signed-in customer whose address is verified.
 *
 * That creates a problem this file has to work around rather than solve. The
 * listing page is prerendered and revalidated - the one measured performance
 * fix on the busiest page in the product, since every printed QR code lands
 * there - and reading the real session means reading headers, which opts the
 * whole route out of static rendering. Every reader would pay a database round
 * trip so the form could know who they are before they touch it.
 *
 * So the resting state is guessed from the `vd_session` hint cookie, exactly as
 * the header does, and the server's answer is the truth. A signed-out reader
 * sees a sign-in prompt instead of a form they cannot submit; anyone the hint
 * gets wrong finds out from a 401 and sees the same dialog. The unverified case
 * has no hint at all and can only arrive as a 403.
 *
 * # Name and email are gone from the form
 *
 * They belong to the account now. The server takes both from the session and
 * ignores anything sent here, so collecting them would be asking for something
 * that cannot change the outcome - and would invite somebody to think they
 * could book under a different address.
 */

export interface BookingFormProps {
  businessId: number
  model: BookingFormModel
  locale: Locale
  /** Seating areas or packages, when the listing has them (Task 12). */
  extras?: BookingExtrasConfig | null
  /** A guest house booked whole: shows the calendar of taken nights (10 December 2026). */
  wholeProperty?: boolean
}

type FieldErrors = Record<string, string>

interface Success {
  reference: string
  status: string
  email: string
}

/**
 * Same subscription as AccountLink: a cookie is external state, and re-reading
 * it when the tab is looked at again means signing in elsewhere fixes this form
 * rather than leaving it showing a sign-in prompt to somebody who just did.
 */
const subscribeToSession = (onChange: () => void) => {
  document.addEventListener('visibilitychange', onChange)
  window.addEventListener('focus', onChange)
  return () => {
    document.removeEventListener('visibilitychange', onChange)
    window.removeEventListener('focus', onChange)
  }
}

/** The query string never changes under a mounted form without a navigation. */
const subscribeToNothing = () => () => {}
const readSearch = () => window.location.search
const noSearch = () => ''

/**
 * The form, filled in from the guest's plans when they arrived with some.
 *
 * A card in the directory links here with `?date=...&time=...&party=...` (see
 * lib/trip). The listing page is prerendered, so the server cannot read that
 * query string without making every listing dynamic; the browser reads it.
 *
 * Read through `useSyncExternalStore` with an empty server snapshot: the page
 * hydrates with the defaults it was rendered with, then the real query string
 * arrives and, because it is the `key`, the fields mount again with the plans
 * in them. No effect setting state, and no hydration mismatch.
 */
export function BookingForm(props: BookingFormProps) {
  const search = useSyncExternalStore(subscribeToNothing, readSearch, noSearch)
  const params = Object.fromEntries(new URLSearchParams(search))
  // Bounded by the form's own dates rather than by a clock: prefillFromTrip
  // drops a day this listing cannot take.
  const initial = prefillFromTrip(props.model, parseTrip(params))
  // "Make another booking" mounts the fields again, so nothing is carried over.
  const [round, setRound] = useState(0)
  return (
    <BookingFormFields
      key={`${round}${search}`}
      {...props}
      initial={initial}
      onAnother={() => setRound(round + 1)}
    />
  )
}

function BookingFormFields({
  businessId,
  model,
  locale,
  extras = null,
  wholeProperty = false,
  initial,
  onAnother,
}: BookingFormProps & { initial: ReturnType<typeof prefillFromTrip>; onAnother: () => void }) {
  const t = useTranslations('booking')
  const common = useTranslations('common')
  const ids = useId()

  const [date, setDate] = useState(initial.date)
  const [time, setTime] = useState(initial.time)
  const [duration, setDuration] = useState(model.durationOptions[0] ?? 60)
  const [nights, setNights] = useState(initial.nights)
  const [partySize, setPartySize] = useState(initial.partySize)
  const [extra, setExtra] = useState<BookingExtrasValue>({
    area: extras?.areas[0]?.key ?? '',
    packageId: '',
  })
  /*
   * A guest house offers only what can be booked (10 December 2026): nights
   * from the owner's minimum stay (exactly a package's nights), people up to
   * the owner's maximum, and the arrival days a chosen package allows. The
   * values used are always one of the offered ones.
   */
  const limits = wholeProperty ? (extras?.limits ?? null) : null
  const chosenPackage = wholeProperty
    ? (extras?.packages.find((pack) => pack.id === extra.packageId) ?? null)
    : null
  const nightOptions =
    model.mode === 'nights'
      ? stayNightOptions(model.nightOptions, limits, chosenPackage)
      : model.nightOptions
  const stayNights = nightOptions.includes(nights) ? nights : (nightOptions[0] ?? nights)
  const partyOptions = wholeProperty
    ? stayPartyOptions(model.minPartySize, model.maxPartySize, limits)
    : null
  const party = partyOptions
    ? Math.min(Math.max(partySize, partyOptions[0]!), partyOptions[partyOptions.length - 1]!)
    : partySize
  const packageAbove = wholeProperty && (extras?.packages.length ?? 0) > 0
  const allowArrival = chosenPackage
    ? (day: string) => packageAllowsArrival(chosenPackage, day, stayNights)
    : undefined

  // The picked time against the closing time (22 December 2026).
  const tableNote = tableTimeNote(model, date, time)

  /** A package picked: its nights, and the first arrival day it allows when the date does not fit. */
  function pickExtra(next: BookingExtrasValue) {
    setExtra(next)
    const pack = extras?.packages.find((row) => row.id === next.packageId)
    if (!wholeProperty || !pack) return
    const packNights = pack.nights ?? stayNights
    if (pack.nights) setNights(pack.nights)
    if (!packageAllowsArrival(pack, date, packNights)) {
      const first = firstPackageArrival(pack, packNights, model.earliestDate, model.latestDate)
      if (first) setDate(first)
    }
  }

  const [phone, setPhone] = useState('')
  const [notes, setNotes] = useState('')
  // Never ticked for the guest: see notesConsent in @vardenia/core.
  const [notesConsent, setNotesConsent] = useState(false)

  const [busy, setBusy] = useState(false)
  const attempt = useRef<{ key: string; id: string } | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [done, setDone] = useState<Success | null>(null)
  const [needsAccount, setNeedsAccount] = useState(false)
  const [unverified, setUnverified] = useState(false)

  /**
   * Whether a customer session exists, read from the hint cookie.
   *
   * The listing page is prerendered - reading the real session on the server
   * would make every listing dynamic, which is the 6ms-versus-350ms trade this
   * whole site is arranged around. So the resting state of the button comes
   * from the same non-httpOnly hint the header uses, and the *truth* comes from
   * the server's answer when the form is submitted.
   *
   * The hint cannot know whether the address is verified. That case is only
   * ever discovered from the 403, which is fine: it is rarer, and a wrong guess
   * here costs a round trip rather than a wrong page.
   */
  const audience = useSyncExternalStore(subscribeToSession, sessionAudience, () => null)
  const signedIn = audience === 'customer'

  /**
   * Where to come back to. Without it, signing in from a listing drops the
   * reader on their account page and they have to find the place again -
   * which, if they arrived from a printed code, they may not be able to.
   */
  const next = useBookingReturn('book')

  const field = (key: string) => (errors[key] ? `${INPUT} ${INPUT_ERROR}` : INPUT)
  const describedBy = (key: string) => (errors[key] ? `${ids}-${key}-error` : undefined)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setRefusal(null)
    setErrors({})

    // A restaurant sends only the start; the server sets the end (Task 4).
    const interval = bookingRequestTimes(model, {
      date,
      time,
      durationMinutes: duration,
      nights: stayNights,
    })

    /**
     * Caught here rather than sent, because the endpoint would answer "those
     * dates do not make sense", which is true and useless. This can only happen
     * from a browser that accepted something the date input should not have.
     */
    if (!interval) {
      setErrors({ date: t('invalidDate') })
      return
    }

    // Too close to closing: the line under the time says the last one, and so does the refusal.
    if (tableNote?.kind === 'too-late') {
      setRefusal(t('lastBookingAt', { time: `\u2066${tableNote.time}\u2069` }))
      return
    }

    /**
     * Notes need the tick (Law 81/2018, Article 91: health information only
     * with explicit agreement). Stopped here, in the guest's language, rather
     * than sent and refused by the server in English. Never dropped silently:
     * a guest who wrote an allergy must not think the place was told.
     */
    if (notes.trim() && !notesConsent) {
      setErrors({ notesConsent: t('notesConsentRequired') })
      return
    }

    setBusy(true)

    const details = {
      business: businessId,
      start: interval.start,
      ...(interval.end ? { end: interval.end } : {}),
      partySize: party,
      ...(extra.area ? { area: extra.area } : {}),
      ...(extra.packageId ? { packageId: extra.packageId } : {}),
      ...(phone.trim() ? { phone } : {}),
      ...(notes.trim() ? { notes, notesConsent } : {}),
      locale,
    }

    /**
     * One id per attempt. Pressing "book" again with the same details, after an
     * answer that never arrived, sends the same id, and the server returns the
     * booking it already made instead of making a second. Change anything and
     * it is a new attempt with a new id.
     */
    const key = JSON.stringify(details)
    if (attempt.current?.key !== key) attempt.current = { key, id: newAttemptId() }

    try {
      const response = await fetch('/booking/request', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        // The cookie carries the session so a signed-in booking lands on the
        // right customer. Same origin, so this is the default - stated because
        // it is load-bearing rather than incidental.
        credentials: 'same-origin',
        body: JSON.stringify({ ...details, requestId: attempt.current.id }),
      })

      const body = (await response.json().catch(() => null)) as {
        ok?: boolean
        reference?: string
        status?: string
        email?: string
        message?: string
        errors?: FieldErrors
      } | null

      if (response.ok && body?.ok && body.reference) {
        // Booked: the next booking from this form is a new attempt.
        attempt.current = null
        setDone({
          reference: body.reference,
          status: body.status ?? 'pending',
          // The address the server actually sent to, which is the account's.
          email: body.email ?? '',
        })
        /**
         * The event the whole print model rests on. A scan is already recorded
         * server-side, but it stops at the redirect - this is the only place
         * that knows a visit turned into a reservation.
         *
         * After `setDone`, and best effort: nothing about the booking depends
         * on it, and the reader has already been told they are booked.
         */
        trackEvent('booking-requested', { status: body.status ?? 'pending' })
        return
      }

      /**
       * The two account refusals, before the generic one. Both are things the
       * reader can fix, and neither is a problem with what they typed - so
       * they get their own panels rather than a red sentence above the form.
       */
      if (response.status === 401) {
        setNeedsAccount(true)
        return
      }

      if (response.status === 403) {
        setUnverified(true)
        return
      }

      if (body?.errors) {
        setErrors(body.errors)
        return
      }

      // The route reports its own failures (our JSON shape: a message or field
      // errors); only a 5xx without that shape, a platform error page that never
      // reached the route, is reported here.
      if (response.status >= 500 && !body?.message && !body?.errors) {
        reportClientError(new Error(`booking request answered ${response.status}`), 'booking.form')
      }
      setRefusal(body?.message ?? common('error'))
    } catch (failure) {
      reportClientError(failure, 'booking.form')
      /**
       * A dropped connection, which on a hotel's guest Wi-Fi is the most likely
       * failure of all. The booking may or may not have been made - `fetch`
       * cannot tell us - so the message must not claim either. It says try
       * again, and the confirmation email is what settles it.
       */
      setRefusal(common('error'))
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    const confirmed = done.status === 'confirmed'

    return (
      <BookingReceipt>
        <p className="font-semibold">{confirmed ? t('confirmedTitle') : t('pendingTitle')}</p>
        <p className="mt-2">
          {confirmed
            ? t('confirmedBody', { email: done.email })
            : t('pendingBody', { email: done.email })}
        </p>

        <p className="mt-4 text-xs uppercase tracking-wider">{t('reference')}</p>
        {/* Selectable, large and monospaced: this is the one string the customer
            may have to read down a phone line. */}
        <p className="mt-1 select-all font-mono text-lg tracking-widest">{done.reference}</p>
        <p className="mt-1 text-xs">{t('referenceHint')}</p>
        {/* The cancellation notice (Task 7; a stay's since Task 12b), stated
            with the booking it now applies to. */}
        {model.cancelNoticeHours ? (
          <p className="mt-3 text-xs">
            {t(cancelNoticeKeys(model.cancelNoticeWording).rule, {
              hours: model.cancelNoticeHours,
            })}
          </p>
        ) : null}

        <button type="button" className={`${SECONDARY_BUTTON} mt-5`} onClick={onAnother}>
          {t('another')}
        </button>
      </BookingReceipt>
    )
  }

  const timeField = (
    <div>
      <label className={LABEL} htmlFor={`${ids}-time`}>
        {t('time')}
      </label>
      <input
        id={`${ids}-time`}
        type="time"
        required
        value={time}
        onChange={(e) => setTime(e.target.value)}
        className={`mt-1.5 ${field('start')}`}
      />
    </div>
  )

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      {model.leadTimeMinutes >= 60 ? (
        <p className="text-ink-500 -mb-2 text-sm">
          {t('leadTime', { hours: Math.round(model.leadTimeMinutes / 60) })}
        </p>
      ) : null}

      {packageAbove && extras ? (
        <PackagePicker config={extras} value={extra} onChange={pickExtra} />
      ) : null}

      <div className={model.restaurant ? undefined : 'grid gap-4 sm:grid-cols-2'}>
        <div>
          <label className={LABEL} htmlFor={`${ids}-date`}>
            {t('date')}
          </label>
          <input
            id={`${ids}-date`}
            type="date"
            required
            value={date}
            /**
             * From the server, and possibly a day stale on a listing that has
             * sat in the cache - see BookingPanel.
             *
             * There was an effect here that corrected it against the browser
             * clock on mount. It went, because `react-hooks/set-state-in-effect`
             * is right that it was a cascading render, and because it was buying
             * very little: this attribute greys out days in a picker, while
             * `checkAvailability` is what actually refuses a booking in the past
             * and says so in a sentence the form already renders. The worst case
             * is a picker that lets you choose a day it should have greyed out,
             * and a clear refusal one click later.
             */
            min={
              chosenPackage?.availableFrom && chosenPackage.availableFrom > model.earliestDate
                ? chosenPackage.availableFrom
                : model.earliestDate
            }
            max={model.latestDate}
            onChange={(e) => setDate(e.target.value)}
            className={`mt-1.5 ${field('date')}`}
            aria-describedby={describedBy('date')}
          />
          {errors.date ? (
            <p id={`${ids}-date-error`} className={ERROR_TEXT}>
              {errors.date}
            </p>
          ) : null}
        </div>

        {model.mode === 'sitting' ? (
          model.restaurant ? null : (
            timeField
          )
        ) : (
          <div>
            <label className={LABEL} htmlFor={`${ids}-nights`}>
              {t('nights')}
            </label>
            <select
              id={`${ids}-nights`}
              value={stayNights}
              onChange={(e) => setNights(Number(e.target.value))}
              className={`mt-1.5 ${INPUT}`}
            >
              {nightOptions.map((n) => (
                <option key={n} value={n}>
                  {t('nightCount', { count: n })}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* A guest house, and since 14 December 2026 a hotel booked without
          room types and a restaurant (one day). The route answers 404 for any
          other kind, and the calendar then shows nothing. */}
      {model.mode === 'nights' || model.restaurant ? (
        <StayCalendar
          businessId={businessId}
          locale={locale}
          earliestDate={model.earliestDate}
          latestDate={model.latestDate}
          checkIn={date}
          nights={model.mode === 'nights' ? stayNights : 1}
          onPick={setDate}
          allowArrival={wholeProperty ? allowArrival : undefined}
          single={model.restaurant}
          // A package can move the date to another month: start the calendar there.
          key={extra.packageId}
        />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        {/* After the calendar: a restaurant's hours depend on the day chosen. */}
        {model.restaurant ? timeField : null}
        {/* Not at a restaurant: its table is held by the listing's own rule. */}
        {model.mode === 'sitting' && !model.restaurant ? (
          <div>
            <label className={LABEL} htmlFor={`${ids}-duration`}>
              {t('duration')}
            </label>
            <select
              id={`${ids}-duration`}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className={`mt-1.5 ${INPUT}`}
            >
              {model.durationOptions.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {durationLabel(minutes, dataLocale(locale))}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div>
          <label className={LABEL} htmlFor={`${ids}-party`}>
            {t('partySize')}
          </label>
          {partyOptions ? (
            <select
              id={`${ids}-party`}
              value={party}
              onChange={(e) => setPartySize(Number(e.target.value))}
              className={`mt-1.5 ${field('partySize')}`}
              aria-describedby={describedBy('partySize')}
            >
              {partyOptions.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          ) : (
            <input
              id={`${ids}-party`}
              type="number"
              required
              inputMode="numeric"
              value={partySize}
              min={model.minPartySize}
              max={model.maxPartySize}
              onChange={(e) => setPartySize(Number(e.target.value))}
              className={`mt-1.5 ${field('partySize')}`}
              aria-describedby={describedBy('partySize')}
            />
          )}
          {errors.partySize ? (
            <p id={`${ids}-partySize-error`} className={ERROR_TEXT}>
              {errors.partySize}
            </p>
          ) : null}
        </div>
      </div>

      {/* How long the table is held (PRD B3): the listing's own rule, said
          where the guest picks the time and the party. Restaurants only. */}
      {model.durationTag ? (
        tableNote?.kind === 'too-late' ? (
          <p className={`${ERROR_TEXT} -mt-2`} role="alert">
            {t('lastBookingAt', { time: `\u2066${tableNote.time}\u2069` })}
          </p>
        ) : (
          <p className="text-ink-500 -mt-2 text-sm">
            {tableNote
              ? t('heldUntilClose', { time: `\u2066${tableNote.time}\u2069` })
              : t(model.durationTag === 'open' ? 'heldForOpen' : 'heldFor2h')}
          </p>
        )
      ) : null}

      {extras ? (
        <BookingExtras
          businessId={businessId}
          config={extras}
          locale={locale}
          // Too late already, and said above: asking the server would say it twice.
          interval={
            tableNote?.kind === 'too-late'
              ? null
              : toInterval({
                  mode: model.mode,
                  date,
                  time,
                  // A restaurant offers no duration: the areas are asked about its
                  // default two hours.
                  durationMinutes: model.restaurant ? RESTAURANT_PREVIEW_MINUTES : duration,
                  nights: stayNights,
                })
          }
          partySize={party}
          value={extra}
          onChange={pickExtra}
          packageAbove={packageAbove}
        />
      ) : null}

      <div>
        <label className={LABEL} htmlFor={`${ids}-phone`}>
          {t('phone')}
        </label>
        <input
          id={`${ids}-phone`}
          type="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className={`mt-1.5 ${INPUT}`}
          aria-describedby={`${ids}-phone-hint`}
        />
        <p id={`${ids}-phone-hint`} className={HINT}>
          {t('phoneHint')}
        </p>
      </div>

      <div>
        <label className={LABEL} htmlFor={`${ids}-notes`}>
          {t('notes')}
        </label>
        <textarea
          id={`${ids}-notes`}
          rows={3}
          maxLength={1000}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className={`mt-1.5 ${INPUT}`}
          aria-describedby={`${ids}-notes-hint`}
        />
        <p id={`${ids}-notes-hint`} className={HINT}>
          {t('notesHint')}
        </p>

        {/*
          The explicit agreement Law 81/2018 asks for before health information
          (an allergy, a wheelchair) is handled. Unticked by default and only
          required once something is written. The hint above carries the rest
          of what Article 88 asks a form to say: optional, who receives it.
        */}
        <label className="mt-3 flex items-start gap-2.5 text-sm" htmlFor={`${ids}-notes-consent`}>
          <input
            id={`${ids}-notes-consent`}
            type="checkbox"
            checked={notesConsent}
            onChange={(e) => {
              setNotesConsent(e.target.checked)
              setErrors((current) => {
                const rest = { ...current }
                delete rest.notesConsent
                return rest
              })
            }}
            className="accent-gold-700 mt-0.5 h-4 w-4 shrink-0"
            aria-describedby={errors.notesConsent ? `${ids}-notesConsent-error` : undefined}
            aria-invalid={errors.notesConsent ? true : undefined}
          />
          <span>{t('notesConsent')}</span>
        </label>
        {errors.notesConsent ? (
          <p id={`${ids}-notesConsent-error`} className={ERROR_TEXT} role="alert">
            {errors.notesConsent}
          </p>
        ) : null}
      </div>

      {/*
        Signed out: the prompt replaces the button rather than sitting beside
        it. A reader who fills in six fields and is then told to make an account
        has done the work twice, and the second time they may not bother.
      */}
      {signedIn ? (
        <button type="submit" disabled={busy} className={`${PRIMARY_BUTTON} vd-booking-submit`}>
          {busy ? t('submitting') : t('submit')}
        </button>
      ) : (
        // Just the two ways in (designer, 1 Dec 2026): no box, no text.
        <div className="vd-account-gate-mini flex flex-wrap gap-2">
          <RegistrationInvite>
            <Link
              href={{ pathname: '/account/signup', query: { next } }}
              className="bg-cedar-900 !text-surface-base hover:bg-cedar-700 inline-flex min-h-11 items-center rounded-md px-4 text-sm font-medium"
            >
              {t('accountCreate')}
            </Link>
          </RegistrationInvite>
          <Link
            href={{ pathname: '/account/login', query: { next } }}
            className="border-ink-300 text-ink-900 hover:border-ink-900 inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-medium"
          >
            {t('accountSignIn')}
          </Link>
        </div>
      )}

      {/* Under the button, where the guest is looking when they press it (9
          December 2026): at the top of the form it was off screen. `role=alert`
          so a refusal is still read out to a screen reader. */}
      {refusal ? (
        <p className={NOTICE_ERROR} role="alert">
          {refusal}
        </p>
      ) : null}

      {/*
        The hint said signed in and the server disagreed. Same panel, arrived at
        from the 401 rather than from the cookie.
      */}
      {needsAccount ? (
        <div className={NOTICE_ERROR} role="alert">
          <p>{t('accountRequired')}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Link href={{ pathname: '/account/login', query: { next } }} className={LINK}>
              {t('accountSignIn')}
            </Link>
          </div>
        </div>
      ) : null}

      {/*
        Signed in but not verified, which today cannot happen and is handled
        anyway.

        Payload refuses to authenticate an unverified customer at all - checked
        against the running server, `/api/customers/me` answers `user: null`
        with a token minted while verified - so this arrives as a 401 rather
        than a 403 and the panel above is what shows. Kept because the refusal
        is the server's to make, not this component's to predict, and because a
        future collection setting could make it reachable without anyone
        thinking to add a branch here.

        The way out of it lives on the sign-in page, where somebody without a
        session can actually reach it.
      */}
      {unverified ? (
        <div className={NOTICE_INFO} role="alert">
          <p>{t('verifyFirst')}</p>
          <Link
            href={{ pathname: '/account/login', query: { next } }}
            className={`${LINK} mt-2 inline-block text-sm`}
          >
            {t('accountSignIn')}
          </Link>
        </div>
      ) : null}

      <p className="text-ink-500 text-xs">
        <Link href="/account" className={LINK}>
          {t('accountLink')}
        </Link>
      </p>
    </form>
  )
}
