import { useTranslations } from 'next-intl'
import { CalendarOff } from 'lucide-react'
import type { Locale } from '@vardenia/i18n'
import { beirutDate, dateLocale } from '../lib/beirut'
import type { UpcomingClosure } from '../lib/upcoming-closures'

/**
 * "12-14 Aug", or "12 Aug" for one day, on Beirut's calendar. The stored
 * YYYY-MM-DD is read at midday UTC so no timezone can move it to a neighbour.
 * The year appears only for a date outside this year. Latin digits, matching
 * the rest of the listing page.
 */
function rangeLabel(p: UpcomingClosure, locale: Locale, thisYear: string): string {
  const from = new Date(`${p.startsOn}T12:00:00Z`)
  const to = new Date(`${p.endsOn}T12:00:00Z`)
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return p.startsOn
  const sameYearAsNow = p.startsOn.startsWith(thisYear) && p.endsOn.startsWith(thisYear)
  const format = new Intl.DateTimeFormat(dateLocale(locale, true), {
    timeZone: 'Asia/Beirut',
    day: 'numeric',
    month: 'short',
    ...(sameYearAsNow ? {} : { year: 'numeric' as const }),
  })
  return p.startsOn === p.endsOn ? format.format(from) : format.formatRange(from, to)
}

/**
 * The restaurant's upcoming closed dates, beside the booking form, so a guest
 * sees them before picking a date the form would refuse. Nothing when there
 * are none.
 */
export function ClosedDatesNotice({
  periods,
  locale,
}: {
  periods: UpcomingClosure[]
  locale: Locale
}) {
  const t = useTranslations('booking')
  if (periods.length === 0) return null
  const thisYear = beirutDate().slice(0, 4)
  return (
    <section
      aria-labelledby="closed-dates-heading"
      className="border-ink-100 bg-surface-raised mt-4 rounded-md border p-4"
    >
      <h3
        id="closed-dates-heading"
        className="text-ink-900 flex items-center gap-2 text-sm font-semibold"
      >
        <CalendarOff className="text-ink-300 size-4 shrink-0" aria-hidden="true" />
        {t('closedDatesTitle')}
      </h3>
      <ul className="text-ink-700 mt-2 space-y-1 text-sm">
        {periods.map((p) => (
          <li key={`${p.startsOn}-${p.endsOn}`} className="tabular-nums">
            {rangeLabel(p, locale, thisYear)}
          </li>
        ))}
      </ul>
    </section>
  )
}
