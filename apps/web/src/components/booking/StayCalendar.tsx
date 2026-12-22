'use client'

import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { dataLocale, type Locale } from '@vardenia/i18n'
import { addDays } from '../../lib/beirut'
import { monthGrid, stayClash } from '../../lib/stay-calendar'

/**
 * Which nights a guest house is free, before the guest picks (10 December
 * 2026). Airbnb, Vrbo and Booking.com all show this; ours used to let the
 * guest pick blind and refuse after.
 *
 * Taken nights (a pending or confirmed stay, or a day the owner closed) come
 * from /booking/taken-nights and are crossed out. Tapping a free day makes it
 * the check-in; the nights select still sets the length, and the stay is
 * shaded. Check-out day is never taken: leaving at 11:00 and arriving at
 * 15:00 is the normal turnover.
 *
 * A guide only, like the quote. A night taken after the calendar loaded is
 * still refused by the booking service, in a sentence the form renders. If the
 * calendar cannot load, it says nothing and the form works as before.
 *
 * Hotels and restaurants too (14 December 2026): the route says which kind it
 * answered for. A hotel's crossed nights are fully booked or closed; a
 * restaurant picks one day (`single`), and its crossed days are closed. A
 * nightlife venue (22 December 2026) picks one night the same way.
 */
export function StayCalendar({
  businessId,
  locale,
  earliestDate,
  latestDate,
  checkIn,
  nights,
  onPick,
  allowArrival,
  single = false,
  hideClash = false,
}: {
  businessId: number | string
  locale: Locale
  earliestDate: string
  latestDate: string
  checkIn: string
  nights: number
  onPick: (date: string) => void
  /** A package's arrival rule: other days cannot be picked (10 December 2026). */
  allowArrival?: (day: string) => boolean
  /** One day, not a stay: a restaurant's date or a night out. No check-out day is drawn. */
  single?: boolean
  /** The form already says why the chosen day is closed. */
  hideClash?: boolean
}) {
  const t = useTranslations('booking')
  const [taken, setTaken] = useState<Set<string> | null>(null)
  const [kind, setKind] = useState<'stay' | 'hotel' | 'closed'>('stay')
  const [month, setMonth] = useState(() => (checkIn || earliestDate).slice(0, 7))

  useEffect(() => {
    const controller = new AbortController()
    fetch(`/booking/taken-nights?business=${encodeURIComponent(String(businessId))}`, {
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { ok?: boolean; nights?: unknown; kind?: unknown } | null) => {
        if (body?.ok && Array.isArray(body.nights)) {
          if (body.kind === 'hotel') setKind('hotel')
          if (body.kind === 'restaurant' || body.kind === 'nightlife') setKind('closed')
          setTaken(new Set(body.nights.filter((n): n is string => typeof n === 'string')))
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [businessId])

  const length = single ? 1 : nights
  const stay = useMemo(() => {
    const days = new Set<string>()
    if (!checkIn) return days
    for (let i = 0; i < length; i++) days.add(addDays(checkIn, i))
    return days
  }, [checkIn, length])
  const checkOut = checkIn && !single ? addDays(checkIn, length) : ''
  const clash = taken ? stayClash(taken, checkIn, length) : false
  // The words for a crossed-out day and for a clash, by what the route read.
  const takenWord = t(
    kind === 'hotel' ? 'calendarFull' : kind === 'closed' ? 'calendarClosed' : 'calendarTaken',
  )
  const clashWord = t(
    kind === 'hotel'
      ? 'calendarClashFull'
      : kind === 'closed'
        ? 'calendarClashClosed'
        : 'calendarClash',
  )

  if (!taken) return null

  const tag = dataLocale(locale)
  const [year, monthNumber] = month.split('-').map(Number) as [number, number]
  const title = new Intl.DateTimeFormat(tag, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(Date.UTC(year, monthNumber - 1, 1))
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    // 2 March 2026 was a Monday: the week starts on Monday.
    new Intl.DateTimeFormat(tag, { weekday: 'narrow', timeZone: 'UTC' }).format(
      Date.UTC(2026, 2, 2 + i),
    ),
  )
  const dayLabel = (day: string) =>
    new Intl.DateTimeFormat(tag, {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(`${day}T00:00:00Z`))

  const firstMonth = earliestDate.slice(0, 7)
  const lastMonth = latestDate.slice(0, 7)
  const shift = (by: number) => {
    const next = new Date(Date.UTC(year, monthNumber - 1 + by, 1)).toISOString().slice(0, 7)
    if (next >= firstMonth && next <= lastMonth) setMonth(next)
  }

  return (
    <section aria-labelledby={`stay-calendar-${businessId}`} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h3 id={`stay-calendar-${businessId}`} className="text-ink-900 text-sm font-semibold">
          {t('calendarTitle')}
        </h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => shift(-1)}
            disabled={month <= firstMonth}
            aria-label={t('calendarPrevious')}
            className={NAV_BUTTON}
          >
            <ChevronLeft aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
          </button>
          <p className="text-ink-900 min-w-32 text-center text-sm font-medium" aria-live="polite">
            {title}
          </p>
          <button
            type="button"
            onClick={() => shift(1)}
            disabled={month >= lastMonth}
            aria-label={t('calendarNext')}
            className={NAV_BUTTON}
          >
            <ChevronRight aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {weekdays.map((name, i) => (
          <div key={i} aria-hidden="true" className="text-ink-500 py-1 text-center text-xs">
            {name}
          </div>
        ))}
        {monthGrid(month).map((day, i) => {
          if (!day) return <div key={`blank-${i}`} aria-hidden="true" />
          const isTaken = taken.has(day)
          const outside =
            day < earliestDate || day > latestDate || (allowArrival ? !allowArrival(day) : false)
          const inStay = stay.has(day)
          const isCheckOut = day === checkOut
          const label = `${dayLabel(day)}${isTaken ? `, ${takenWord}` : ''}`
          return (
            <button
              key={day}
              type="button"
              disabled={isTaken || outside}
              aria-pressed={day === checkIn}
              aria-label={label}
              onClick={() => onPick(day)}
              className={`${DAY} ${
                inStay
                  ? isTaken
                    ? 'bg-state-danger text-surface-base line-through'
                    : 'bg-cedar-900 text-surface-base'
                  : isTaken
                    ? 'bg-surface-sunken text-ink-500 line-through'
                    : outside
                      ? 'text-ink-500'
                      : isCheckOut
                        ? 'border-cedar-900 text-ink-900 hover:bg-gold-100 border'
                        : 'text-ink-900 hover:bg-gold-100'
              }`}
            >
              {Number(day.slice(8))}
            </button>
          )
        })}
      </div>

      <ul className="text-ink-500 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="bg-cedar-900 h-3 w-3 rounded-md" />
          {t(single ? 'calendarYourDate' : 'calendarYourStay')}
        </li>
        <li className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="bg-surface-sunken border-ink-100 h-3 w-3 rounded-md border"
          />
          {takenWord}
        </li>
      </ul>

      {clash && !hideClash ? (
        <p role="alert" className="text-state-danger text-sm">
          {clashWord}
        </p>
      ) : null}
    </section>
  )
}

const NAV_BUTTON =
  'text-ink-900 hover:bg-surface-sunken flex h-11 w-11 items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-300 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none transition-colors duration-150'

const DAY =
  'flex h-11 items-center justify-center rounded-md text-sm tabular-nums transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-300 disabled:cursor-not-allowed'
