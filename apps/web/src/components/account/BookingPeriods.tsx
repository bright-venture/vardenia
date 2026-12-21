import type { ReactNode } from 'react'
import Form from 'next/form'
import { getTranslations } from 'next-intl/server'
import { BOOKING_STATUSES } from '@vardenia/core/booking'
import type { Locale } from '@vardenia/i18n'
import { getPathname, Link } from '../../i18n/routing'
import type { customerBookingResults } from '../../lib/customer-booking-filters'
import { INPUT } from '../formStyles'
import { Button } from '../ui/Button'
import { Pagination } from '../Pagination'

export async function BookingPeriods({
  results,
  locale,
  children,
}: {
  results: ReturnType<typeof customerBookingResults>
  locale: Locale
  children: ReactNode
}) {
  const t = await getTranslations('account')
  const labels = await getTranslations('partner')
  const statusLabel = await getTranslations('bookingStatus')
  const { period, counts, links, status, from, to, error } = results
  const total = counts.upcoming + counts.past
  return (
    <div className="reader-periods">
      <Form
        key={[period, status, from, to, error].join('/')}
        action={getPathname({ locale, href: '/account' })}
        scroll={false}
        className="reader-filters"
        aria-label={labels('filters')}
      >
        <input type="hidden" name="period" value={period} />
        <label>
          {labels('statusLabel')}
          <select name="status" defaultValue={status} className={INPUT}>
            <option value="all">{labels('statusAll')}</option>
            {BOOKING_STATUSES.map((value) => (
              <option key={value} value={value}>
                {statusLabel(value)}
              </option>
            ))}
          </select>
        </label>
        {(['from', 'to'] as const).map((key) => (
          <label key={key}>
            {key === 'from' ? t('bookingFrom') : t('bookingTo')}
            <input
              type="date"
              name={key}
              dir="ltr"
              defaultValue={key === 'from' ? from : to}
              min="2000-01-01"
              max="2099-12-31"
              className={INPUT}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'booking-date-error' : undefined}
            />
          </label>
        ))}
        {error && (
          <p id="booking-date-error" role="alert" className="text-state-danger">
            {t(error)}
          </p>
        )}
        <div className="reader-filter-actions">
          <Button type="submit">{t('applyBookings')}</Button>
          {results.filtered ? (
            <Link href={'/account?period=' + period} scroll={false}>
              {labels('clearFilters')}
            </Link>
          ) : (
            <button type="reset">{labels('clearFilters')}</button>
          )}
        </div>
      </Form>
      {total > 0 ? (
        <>
          <nav className="reader-period" aria-label={t('bookings')}>
            {(['upcoming', 'past'] as const).map(
              (key) =>
                counts[key] > 0 && (
                  <Link
                    key={key}
                    href={links[key]}
                    aria-current={period === key ? 'page' : undefined}
                    scroll={false}
                  >
                    {t(key)} <span>{counts[key]}</span>
                  </Link>
                ),
            )}
          </nav>
          {children}
          <Pagination
            page={results.page}
            totalPages={results.totalPages}
            base={links[period]}
            className="mt-6"
          />
        </>
      ) : (
        !error && (
          <p className="reader-no-matches" role="status">
            {labels('noMatches')}
          </p>
        )
      )}
    </div>
  )
}
