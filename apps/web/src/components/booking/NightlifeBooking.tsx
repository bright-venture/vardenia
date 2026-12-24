'use client'

import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslations } from 'next-intl'
import type { Locale } from '@vardenia/i18n'
import { eventNightFor, nightOf, quoteNightlife } from '@vardenia/core/nightlife'
import { formatUsd } from '@vardenia/core/price-quote'
import { RegistrationInvite } from '../RegistrationInvite'
import { useBookingReturn } from '../useBookingReturn'
import { Link } from '../../i18n/routing'
import { BookingReceipt } from './BookingReceipt'
import { StayCalendar } from './StayCalendar'
import {
  bookingRequestTimes,
  newAttemptId,
  tableTimeNote,
  type BookingFormModel,
} from '../../lib/booking-form'
import type { NightlifePublic } from '../../lib/nightlife-config'
import { isAfterMidnight, nearestTime, nightTimesFor } from '../../lib/night-times'
import { trackEvent } from '../../lib/analytics'
import { sessionAudience } from '../../lib/session-hint'
import { reportClientError } from '../../lib/report-client'
import {
  ERROR_TEXT,
  HINT,
  INPUT,
  LABEL,
  NOTICE_ERROR,
  NOTICE_INFO,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
} from '../formStyles'

/**
 * The nightlife booking form (17 December 2026; spec
 * docs/superpowers/specs/2026-12-17-nightlife-booking-design.md).
 *
 * Four steps - the night, the table, the package and extras, the details -
 * over the venue's own choices. A venue that has set nothing up gets two
 * steps (the night, the details) and books table only. The running total is
 * core quoteNightlife, the same function the server uses; the server
 * recomputes it, and this form never sends a price.
 *
 * Like every booking form here it says nothing about availability: sending is
 * the only thing that asks the venue, and the venue answers later.
 */

export interface NightlifeBookingProps {
  businessId: number
  model: BookingFormModel
  locale: Locale
  nightlife: NightlifePublic
}

/** Server errors the form already shows beside their own input; any other is shown as a notice. */
const SHOWN_BESIDE_INPUT = new Set(['notesConsent', 'rules'])

type Step = 'night' | 'table' | 'packages' | 'details'
type FieldErrors = Record<string, string>

/** The next calendar day of a YYYY-MM-DD date ('' when it is not one). */
function nextDay(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return date
  parsed.setUTCDate(parsed.getUTCDate() + 1)
  return parsed.toISOString().slice(0, 10)
}

const subscribeToSession = (onChange: () => void) => {
  document.addEventListener('visibilitychange', onChange)
  window.addEventListener('focus', onChange)
  return () => {
    document.removeEventListener('visibilitychange', onChange)
    window.removeEventListener('focus', onChange)
  }
}

/** The time to the minute, so the list of times is not rebuilt on every render. */
const currentMinute = () => Math.floor(Date.now() / 60_000) * 60_000

/** "Make another booking" mounts the form again: step one, nothing carried over. */
export function NightlifeBooking(props: NightlifeBookingProps) {
  const [round, setRound] = useState(0)
  return (
    <NightlifeBookingSteps
      key={round}
      {...props}
      restarted={round > 0}
      onAnother={() => setRound(round + 1)}
    />
  )
}

function NightlifeBookingSteps({
  businessId,
  model,
  locale,
  nightlife,
  restarted,
  onAnother,
}: NightlifeBookingProps & { restarted: boolean; onAnother: () => void }) {
  const t = useTranslations('nightlife')
  const b = useTranslations('booking')
  const common = useTranslations('common')
  const ids = useId()
  const next = useBookingReturn('book')

  const steps: Step[] = [
    'night',
    ...(nightlife.tableTypes.length > 0 ? (['table'] as const) : []),
    ...(nightlife.packages.length + nightlife.extras.length > 0 ? (['packages'] as const) : []),
    'details',
  ]
  const [at, setAt] = useState(0)
  const step = steps[at]!

  // Focus follows the step, so a keyboard or screen reader user lands on its heading.
  // A form started again takes it too: the button that was pressed is gone.
  const heading = useRef<HTMLHeadingElement>(null)
  // The step focus was last given to, not a "first run" flag: an effect that runs
  // twice for one step (React Strict Mode) then took focus as the page opened,
  // and pulled a link to #reviews back up to this form.
  const focusedStep = useRef(restarted ? -1 : 0)
  useEffect(() => {
    if (focusedStep.current === at) return
    focusedStep.current = at
    heading.current?.focus()
  }, [at])

  const [date, setDate] = useState(model.earliestDate)
  const [wantedTime, setWantedTime] = useState('21:00')
  const [party, setParty] = useState(model.defaultPartySize)
  const [tableType, setTableType] = useState('')
  const [smoking, setSmoking] = useState(false)
  const [packageId, setPackageId] = useState('')
  const [extraId, setExtraId] = useState('')
  const [occasion, setOccasion] = useState('')
  const [phone, setPhone] = useState('')
  const [notes, setNotes] = useState('')
  const [notesConsent, setNotesConsent] = useState(false)
  const [rules, setRules] = useState(false)

  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const attempt = useRef<{ key: string; id: string } | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [done, setDone] = useState<{
    reference: string
    status: string
    email: string
    total: number | null
  } | null>(null)
  const [needsAccount, setNeedsAccount] = useState(false)

  const audience = useSyncExternalStore(subscribeToSession, sessionAudience, () => null)
  const signedIn = audience === 'customer'

  // A time before 06:00 is the small hours of the chosen night (core nightOf), so
  // "Friday, 01:00" is Saturday 01:00 on the calendar and still Friday's night.
  const now = useSyncExternalStore(subscribeToSession, currentMinute, () => null)
  // Null when the venue lists no hours: the guest then types any time.
  const offeredTimes = nightTimesFor({
    hours: nightlife.openingHours,
    night: date,
    leadTimeMinutes: model.leadTimeMinutes,
    lastBookingMinutes: model.lastBookingMinutes,
    now,
  })
  const time = offeredTimes ? nearestTime(offeredTimes, wantedTime) : wantedTime
  const evening = (offeredTimes ?? []).filter((option) => !isAfterMidnight(option))
  const smallHours = (offeredTimes ?? []).filter(isAfterMidnight)
  const noTimes = date !== '' && offeredTimes?.length === 0
  const calendarDate = isAfterMidnight(time) ? nextDay(date) : date
  const heldUntil = tableTimeNote(model, calendarDate, time)
  const times = bookingRequestTimes(model, {
    date: calendarDate,
    time,
    durationMinutes: 0,
    nights: 1,
  })
  const night = times ? nightOf(new Date(times.start)) : null
  const event = night ? eventNightFor(nightlife.eventNights, night) : null
  const closed = event?.closed === true

  const config = {
    tableTypes: nightlife.tableTypes,
    packages: nightlife.packages,
    extras: nightlife.extras,
    rules: nightlife.rules,
  }
  const quoteFor = (over: { tableType?: string; packageId?: string; extraId?: string }) =>
    night
      ? quoteNightlife({
          config,
          eventNights: nightlife.eventNights,
          night,
          partySize: party,
          ...(over.tableType ? { tableType: over.tableType } : {}),
          ...(over.packageId ? { packageId: over.packageId } : {}),
          ...(over.extraId ? { extraId: over.extraId } : {}),
        })
      : null

  const seatsFit = (type: { minSeats?: number | null; maxSeats?: number | null }) =>
    !(typeof type.minSeats === 'number' && party < type.minSeats) &&
    !(typeof type.maxSeats === 'number' && party > type.maxSeats)
  const fittingTypes = nightlife.tableTypes.filter(seatsFit)
  const chosenType = fittingTypes.find((type) => type.id === tableType)?.id ?? ''
  const offeredPackages = nightlife.packages.filter(
    (pack) => quoteFor({ tableType: chosenType, packageId: pack.id })?.ok === true,
  )
  const chosenPackage = offeredPackages.find((pack) => pack.id === packageId)?.id ?? ''
  const chosenExtra = nightlife.extras.find((extra) => extra.id === extraId)?.id ?? ''
  const quote = quoteFor({ tableType: chosenType, packageId: chosenPackage, extraId: chosenExtra })

  const priceText = (price: number, unit: string) =>
    unit === 'per-guest'
      ? t('pricePerGuest', { price: formatUsd(price) })
      : unit === 'per-table'
        ? t('pricePerTable', { price: formatUsd(price) })
        : formatUsd(price)

  const eventLabel = event
    ? t('eventBanner', {
        name: event.name,
        type: event.type ? t(`eventType.${event.type}`) : t('eventType.other'),
      })
    : null

  const canContinue =
    step === 'night'
      ? Boolean(times) &&
        !closed &&
        Number.isInteger(party) &&
        party >= model.minPartySize &&
        party <= model.maxPartySize
      : step === 'table'
        ? fittingTypes.length > 0 && chosenType !== ''
        : true

  const shownBeside = (key: string) =>
    SHOWN_BESIDE_INPUT.has(key) || (key === 'date' && step === 'night')

  const whyNot = canContinue
    ? null
    : step === 'night'
      ? closed
        ? t('eventClosedNote')
        : noTimes
          ? t('noTimes')
          : !times
            ? b('invalidDate')
            : t('partyInvalid')
      : step === 'table'
        ? fittingTypes.length === 0
          ? t('noTableFits')
          : t('chooseTable')
        : null

  /** An answered question takes its message away at once, not on the next send. */
  const clearError = (key: string) =>
    setErrors((current) => {
      const rest = { ...current }
      delete rest[key]
      return rest
    })

  const go = (delta: number) => {
    setRefusal(null)
    setErrors({})
    setAt((current) => Math.min(Math.max(current + delta, 0), steps.length - 1))
  }

  async function send() {
    if (sending.current) return
    setRefusal(null)
    setErrors({})
    if (!times) {
      setErrors({ date: b('invalidDate') })
      return
    }
    if (notes.trim() && !notesConsent) {
      setErrors({ notesConsent: b('notesConsentRequired') })
      return
    }
    if (nightlife.hasRules && !rules) {
      setErrors({ rules: t('rulesRequired') })
      return
    }

    const details = {
      business: businessId,
      start: times.start,
      partySize: party,
      ...(chosenType
        ? { tableType: chosenType, ...(nightlife.smokingSection ? { smoking } : {}) }
        : {}),
      ...(chosenPackage ? { packageId: chosenPackage } : {}),
      ...(chosenExtra ? { extraId: chosenExtra } : {}),
      ...(occasion.trim() ? { occasion: occasion.trim() } : {}),
      ...(nightlife.hasRules ? { rulesAccepted: true } : {}),
      ...(phone.trim() ? { phone } : {}),
      ...(notes.trim() ? { notes, notesConsent } : {}),
      locale,
    }
    const key = JSON.stringify(details)
    if (attempt.current?.key !== key) attempt.current = { key, id: newAttemptId() }

    sending.current = true
    setBusy(true)
    try {
      const response = await fetch('/booking/request', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ ...details, requestId: attempt.current.id }),
      })
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean
        reference?: string
        status?: string
        email?: string
        price?: { total?: number }
        message?: string
        errors?: FieldErrors
      } | null

      if (response.ok && body?.ok && body.reference) {
        attempt.current = null
        setDone({
          reference: body.reference,
          status: body.status ?? 'pending',
          email: body.email ?? '',
          total: typeof body.price?.total === 'number' ? body.price.total : null,
        })
        trackEvent('booking-requested', { status: body.status ?? 'pending' })
        return
      }
      if (response.status === 401 || response.status === 403) {
        setNeedsAccount(true)
        return
      }
      if (body?.errors) {
        setErrors(body.errors)
        return
      }
      if (response.status >= 500 && !body?.message && !body?.errors) {
        reportClientError(new Error(`booking request answered ${response.status}`), 'booking.form')
      }
      setRefusal(body?.message ?? common('error'))
    } catch (failure) {
      reportClientError(failure, 'booking.form')
      setRefusal(common('error'))
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (step !== 'details') {
      if (canContinue) go(1)
      return
    }
    void send()
  }

  if (done) {
    const confirmed = done.status === 'confirmed'
    return (
      <BookingReceipt>
        <p className="font-semibold">{confirmed ? b('confirmedTitle') : b('pendingTitle')}</p>
        <p className="mt-2">
          {confirmed
            ? b('confirmedBody', { email: done.email })
            : b('pendingBody', { email: done.email })}
        </p>
        <p className="mt-4 text-xs uppercase tracking-wider">{b('reference')}</p>
        <p className="mt-1 select-all font-mono text-lg tracking-widest">{done.reference}</p>
        <p className="mt-1 text-xs">{b('referenceHint')}</p>
        {done.total !== null && done.total > 0 ? (
          <p className="mt-3 text-sm">
            <span className="font-medium">
              {t('total')} {formatUsd(done.total)}
            </span>
            <span className="block text-xs">{t('dueAtVenue')}</span>
          </p>
        ) : null}
        <button type="button" className={`${SECONDARY_BUTTON} mt-5`} onClick={onAnother}>
          {b('another')}
        </button>
      </BookingReceipt>
    )
  }

  const radioRow = (
    name: string,
    value: string,
    checked: boolean,
    onChange: () => void,
    title: string,
    sub?: string | null,
    side?: string | null,
  ) => (
    <label
      key={`${name}-${value}`}
      className={`flex cursor-pointer items-start justify-between gap-3 rounded-md border p-3 text-sm ${
        checked ? 'border-ink-900 bg-surface-base' : 'border-ink-100'
      }`}
    >
      <span className="flex items-start gap-2.5">
        <input
          type="radio"
          name={name}
          value={value}
          checked={checked}
          onChange={onChange}
          className="accent-gold-700 mt-0.5 h-4 w-4 shrink-0"
        />
        <span>
          <span className="text-ink-900 block font-medium">{title}</span>
          {sub ? <span className="text-ink-500 block text-xs">{sub}</span> : null}
        </span>
      </span>
      {side ? <span className="text-ink-900 shrink-0 font-medium">{side}</span> : null}
    </label>
  )

  const seatsText = (type: { minSeats?: number | null; maxSeats?: number | null }) =>
    typeof type.minSeats === 'number' && typeof type.maxSeats === 'number'
      ? t('seats', { min: type.minSeats, max: type.maxSeats })
      : typeof type.maxSeats === 'number'
        ? t('seatsUpTo', { max: type.maxSeats })
        : typeof type.minSeats === 'number'
          ? t('seatsFrom', { min: type.minSeats })
          : null

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <p className="text-ink-500 text-xs uppercase tracking-wider">
        {t('stepOf', { n: at + 1, total: steps.length })}
      </p>
      <h3
        ref={heading}
        tabIndex={-1}
        data-step-heading=""
        className="text-ink-900 -mt-3 text-base font-semibold outline-none"
      >
        {t(
          step === 'night'
            ? 'stepNight'
            : step === 'table'
              ? 'stepTable'
              : step === 'packages'
                ? 'stepPackages'
                : 'stepDetails',
        )}
      </h3>

      {step === 'night' ? (
        <>
          <p className="text-ink-700 text-sm">{t('nightHint')}</p>
          <div>
            <label className={LABEL} htmlFor={`${ids}-date`}>
              {b('date')}
            </label>
            <input
              id={`${ids}-date`}
              type="date"
              required
              value={date}
              min={model.earliestDate}
              max={model.latestDate}
              onChange={(e) => setDate(e.target.value)}
              className={`mt-1.5 ${INPUT}`}
            />
            {errors.date ? <p className={ERROR_TEXT}>{errors.date}</p> : null}
          </div>
          {/* The same calendar as restaurants (22 December 2026): closed nights crossed out. */}
          <StayCalendar
            businessId={businessId}
            locale={locale}
            earliestDate={model.earliestDate}
            latestDate={model.latestDate}
            checkIn={date}
            nights={1}
            onPick={setDate}
            single
            hideClash={closed || noTimes}
          />
          {/* After the calendar: the times on offer depend on the night chosen. */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={LABEL} htmlFor={`${ids}-time`}>
                {b('time')}
              </label>
              {offeredTimes ? (
                <select
                  id={`${ids}-time`}
                  required
                  value={time}
                  disabled={noTimes}
                  onChange={(e) => setWantedTime(e.target.value)}
                  className={`mt-1.5 ${INPUT}`}
                >
                  {evening.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                  {smallHours.length > 0 ? (
                    <optgroup label={t('afterMidnight')}>
                      {smallHours.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                </select>
              ) : (
                <input
                  id={`${ids}-time`}
                  type="time"
                  required
                  value={time}
                  onChange={(e) => setWantedTime(e.target.value)}
                  className={`mt-1.5 ${INPUT}`}
                />
              )}
            </div>
            <div>
              <label className={LABEL} htmlFor={`${ids}-party`}>
                {b('partySize')}
              </label>
              <input
                id={`${ids}-party`}
                type="number"
                required
                inputMode="numeric"
                value={party}
                min={model.minPartySize}
                max={model.maxPartySize}
                onChange={(e) => setParty(Number(e.target.value))}
                className={`mt-1.5 ${INPUT}`}
              />
            </div>
          </div>
          {eventLabel ? (
            <p className="bg-surface-base text-ink-900 rounded-md p-3 text-sm font-medium">
              {eventLabel}
              {event?.startTime ? (
                <span className="text-ink-500 ms-2 font-normal">
                  {t('eventStarts', { time: event.startTime })}
                </span>
              ) : null}
            </p>
          ) : null}
          {closed ? (
            <p className={NOTICE_ERROR} role="alert">
              {t('eventClosedNote')}
            </p>
          ) : null}
          {model.durationTag ? (
            <p className="text-ink-500 text-sm">
              {heldUntil?.kind === 'until-close'
                ? b('heldUntilClose', { time: `\u2066${heldUntil.time}\u2069` })
                : b(model.durationTag === 'open' ? 'heldForOpenVenue' : 'heldFor2h')}
            </p>
          ) : null}
        </>
      ) : null}

      {step === 'table' ? (
        <>
          <p className="text-ink-700 text-sm">{t('tableHint')}</p>
          {fittingTypes.length === 0 ? (
            <p className={NOTICE_INFO}>{t('noTableFits')}</p>
          ) : (
            <div className="flex flex-col gap-2" role="radiogroup" aria-label={t('tableType')}>
              {fittingTypes.map((type) =>
                radioRow(
                  `${ids}-table`,
                  type.id,
                  chosenType === type.id,
                  () => setTableType(type.id),
                  type.name,
                  [type.note, seatsText(type)].filter(Boolean).join(' · ') || null,
                ),
              )}
            </div>
          )}
          {/* Only where the owner says there is one (22 December 2026). */}
          {nightlife.smokingSection ? (
            <label className="flex min-h-[44px] items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={smoking}
                onChange={(e) => setSmoking(e.target.checked)}
                className="accent-gold-700 h-4 w-4"
              />
              <span>{t('smoking')}</span>
            </label>
          ) : null}
          <p className={HINT}>{t('tableNote')}</p>
        </>
      ) : null}

      {step === 'packages' ? (
        <>
          <p className="text-ink-700 text-sm">{t('packagesHint')}</p>
          <div className="flex flex-col gap-2" role="radiogroup" aria-label={t('stepPackages')}>
            {radioRow(
              `${ids}-package`,
              '',
              chosenPackage === '',
              () => setPackageId(''),
              t('tableOnly'),
              t('tableOnlyNote'),
            )}
            {offeredPackages.map((pack) =>
              radioRow(
                `${ids}-package`,
                pack.id,
                chosenPackage === pack.id,
                () => setPackageId(pack.id),
                pack.name,
                [pack.description, pack.drinks].filter(Boolean).join(' · ') || null,
                priceText(pack.price, pack.unit),
              ),
            )}
          </div>
          {nightlife.extras.length > 0 ? (
            <div>
              <label className={LABEL} htmlFor={`${ids}-extra`}>
                {t('extraLabel')}
              </label>
              <select
                id={`${ids}-extra`}
                value={chosenExtra}
                onChange={(e) => setExtraId(e.target.value)}
                className={`mt-1.5 ${INPUT}`}
              >
                <option value="">{t('noExtra')}</option>
                {nightlife.extras.map((extra) => (
                  <option key={extra.id} value={extra.id}>
                    {extra.name} · {priceText(extra.price, extra.unit)}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {quote?.ok && quote.lines.length > 0 ? (
            <div className="border-ink-100 rounded-md border p-3 text-sm">
              <p className="flex justify-between font-medium">
                <span>{t('total')}</span>
                <span>{formatUsd(quote.total)}</span>
              </p>
              <p className="text-ink-500 text-xs">{t('dueAtVenue')}</p>
            </div>
          ) : null}
        </>
      ) : null}

      {step === 'details' ? (
        <>
          <p className="text-ink-700 text-sm">{t('detailsHint')}</p>
          <div className="border-ink-100 rounded-md border p-4 text-sm">
            <p className="text-ink-500 text-xs uppercase tracking-wider">{t('summaryTitle')}</p>
            <p className="text-ink-900 mt-1 font-medium">
              {date} · {time} · {party}
            </p>
            {eventLabel ? <p className="text-ink-700">{eventLabel}</p> : null}
            {chosenType ? (
              <p className="text-ink-700">
                {nightlife.tableTypes.find((type) => type.id === chosenType)?.name}
              </p>
            ) : null}
            {quote?.ok && quote.lines.length > 0 ? (
              <>
                <ul className="mt-2">
                  {quote.lines.map((line) => (
                    <li key={line.label} className="flex justify-between gap-3">
                      <span>{line.label}</span>
                      <span>{formatUsd(line.amount)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 flex justify-between font-medium">
                  <span>{t('total')}</span>
                  <span>{formatUsd(quote.total)}</span>
                </p>
                <p className="text-ink-500 text-xs">{t('dueAtVenue')}</p>
              </>
            ) : null}
          </div>

          {nightlife.entryPrice || nightlife.minimumCharge ? (
            <div className="border-ink-100 rounded-md border p-4 text-sm">
              <ul className="text-ink-700 space-y-0.5">
                {nightlife.entryPrice ? (
                  <li>{t('entryCharge', { price: formatUsd(nightlife.entryPrice) })}</li>
                ) : null}
                {nightlife.minimumCharge ? (
                  <li>{t('minimumCharge', { price: formatUsd(nightlife.minimumCharge) })}</li>
                ) : null}
              </ul>
              <p className="text-ink-500 mt-1 text-xs">{t('venueChargesNote')}</p>
            </div>
          ) : null}

          <div>
            <label className={LABEL} htmlFor={`${ids}-occasion`}>
              {t('occasion')}
            </label>
            <input
              id={`${ids}-occasion`}
              type="text"
              maxLength={80}
              value={occasion}
              onChange={(e) => setOccasion(e.target.value)}
              className={`mt-1.5 ${INPUT}`}
            />
            <p className={HINT}>{t('occasionHint')}</p>
          </div>

          <div>
            <label className={LABEL} htmlFor={`${ids}-phone`}>
              {b('phone')}
            </label>
            <input
              id={`${ids}-phone`}
              type="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={`mt-1.5 ${INPUT}`}
            />
            <p className={HINT}>{b('phoneHint')}</p>
          </div>

          <div>
            <label className={LABEL} htmlFor={`${ids}-notes`}>
              {b('notes')}
            </label>
            <textarea
              id={`${ids}-notes`}
              rows={3}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={`mt-1.5 ${INPUT}`}
            />
            <p className={HINT}>{b('notesHint')}</p>
            <label className="mt-3 flex items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={notesConsent}
                onChange={(e) => {
                  setNotesConsent(e.target.checked)
                  clearError('notesConsent')
                }}
                className="accent-gold-700 mt-0.5 h-4 w-4 shrink-0"
              />
              <span>{b('notesConsent')}</span>
            </label>
            {errors.notesConsent ? (
              <p className={ERROR_TEXT} role="alert">
                {errors.notesConsent}
              </p>
            ) : null}
          </div>

          {nightlife.hasRules ? (
            <div className="border-ink-100 rounded-md border p-4 text-sm">
              <p className="text-ink-900 font-medium">{t('rulesTitle')}</p>
              <ul className="text-ink-700 mt-1 space-y-0.5">
                {nightlife.rules?.minAge ? (
                  <li>{t('minAge', { age: nightlife.rules.minAge })}</li>
                ) : null}
                {nightlife.rules?.dressCode ? (
                  <li>{t('dressCode', { code: nightlife.rules.dressCode })}</li>
                ) : null}
                {nightlife.rules?.holdMinutes ? (
                  <li>{t('holdFor', { minutes: nightlife.rules.holdMinutes })}</li>
                ) : null}
              </ul>
              <label className="mt-1 flex min-h-[44px] items-center gap-2.5">
                <input
                  id={`${ids}-rules`}
                  type="checkbox"
                  checked={rules}
                  aria-invalid={errors.rules ? true : undefined}
                  aria-describedby={errors.rules ? `${ids}-rules-error` : undefined}
                  onChange={(e) => {
                    setRules(e.target.checked)
                    clearError('rules')
                  }}
                  className="accent-gold-700 h-4 w-4 shrink-0"
                />
                <span>{t('rulesAccept')}</span>
              </label>
              {errors.rules ? (
                <p id={`${ids}-rules-error`} className={ERROR_TEXT} role="alert">
                  {errors.rules}
                </p>
              ) : null}
            </div>
          ) : null}

          <p className={HINT}>{t('confirmationNote')}</p>
        </>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        {at > 0 ? (
          <button type="button" disabled={busy} className={SECONDARY_BUTTON} onClick={() => go(-1)}>
            {t('back')}
          </button>
        ) : null}
        {step !== 'details' ? (
          <button
            type="button"
            disabled={!canContinue}
            aria-describedby={whyNot ? `${ids}-why` : undefined}
            className={PRIMARY_BUTTON}
            onClick={() => canContinue && go(1)}
          >
            {t('continue')}
          </button>
        ) : signedIn ? (
          <button type="submit" disabled={busy} className={`${PRIMARY_BUTTON} vd-booking-submit`}>
            {busy ? b('submitting') : t('submit')}
          </button>
        ) : (
          <div className="vd-account-gate-mini flex flex-wrap gap-2">
            <RegistrationInvite>
              <Link
                href={{ pathname: '/account/signup', query: { next } }}
                className="bg-cedar-900 !text-surface-base hover:bg-cedar-700 inline-flex min-h-11 items-center rounded-md px-4 text-sm font-medium"
              >
                {b('accountCreate')}
              </Link>
            </RegistrationInvite>
            <Link
              href={{ pathname: '/account/login', query: { next } }}
              className="border-ink-300 text-ink-900 hover:border-ink-900 inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-medium"
            >
              {b('accountSignIn')}
            </Link>
          </div>
        )}
      </div>

      {whyNot ? (
        <p id={`${ids}-why`} className={HINT}>
          {whyNot}
        </p>
      ) : null}
      {Object.entries(errors).filter(([key]) => !shownBeside(key)).length > 0 ? (
        <p className={NOTICE_ERROR} role="alert">
          {Object.entries(errors)
            .filter(([key]) => !shownBeside(key))
            .map(([, message]) => message)
            .join(' ')}
        </p>
      ) : null}
      {refusal ? (
        <p className={NOTICE_ERROR} role="alert">
          {refusal}
        </p>
      ) : null}
      {needsAccount ? (
        <div className={NOTICE_ERROR} role="alert">
          <p>{b('accountRequired')}</p>
          <Link
            href={{ pathname: '/account/login', query: { next } }}
            className="mt-2 inline-block text-sm underline"
          >
            {b('accountSignIn')}
          </Link>
        </div>
      ) : null}
    </form>
  )
}
