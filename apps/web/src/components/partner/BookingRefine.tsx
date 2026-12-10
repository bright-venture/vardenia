'use client'

import { BOOKING_STATUSES } from '@vardenia/core/booking'
import { useRouter } from '../../i18n/routing'
import {
  BOOKING_SORTS,
  bookingFilterQuery,
  type BookingFilter,
  type BookingSort,
} from '../../lib/booking-filters'

/**
 * The second row of the owner's booking filters: status, one day and the
 * order (restaurant booking B6, 9 December 2026).
 *
 * Each control applies as soon as it changes, like the chips above it, so
 * there is no "Show" button to forget. The view still lives in the address
 * (lib/booking-filters), so it can be bookmarked and the back button undoes
 * it. Status is a menu from tablet width up; on a phone the scrolling chip
 * rail above does that job.
 */

const CONTROL =
  'border-ink-100 bg-surface-raised text-ink-900 hover:border-ink-300 focus-visible:ring-gold-300 h-11 w-full rounded-md border px-3 text-sm outline-none transition-colors focus-visible:ring-2'
const LABEL = 'text-ink-500 mb-1.5 block text-xs font-medium'

export interface BookingRefineLabels {
  status: string
  statusAll: string
  statuses: Record<string, string>
  day: string
  order: string
  orderDefault: string
  orders: Record<BookingSort, string>
}

export function BookingRefine({
  filter,
  labels,
}: {
  filter: BookingFilter
  labels: BookingRefineLabels
}) {
  const router = useRouter()
  const go = (next: Partial<BookingFilter>) =>
    router.push(`/partner${bookingFilterQuery({ ...filter, ...next })}`, { scroll: false })

  return (
    <div className="vd-booking-refine grid grid-cols-2 gap-3 md:grid-cols-3">
      <label className="hidden md:block">
        <span className={LABEL}>{labels.status}</span>
        <select
          className={CONTROL}
          value={filter.status}
          onChange={(event) => go({ status: event.target.value as BookingFilter['status'] })}
        >
          <option value="all">{labels.statusAll}</option>
          {BOOKING_STATUSES.map((value) => (
            <option key={value} value={value}>
              {labels.statuses[value] ?? value}
            </option>
          ))}
        </select>
      </label>

      <label className="block">
        <span className={LABEL}>{labels.day}</span>
        {/* Uncontrolled, and applied only once the year is a real one:
            typing "2026" passes through 0002, 0020 and 0202, and each of those
            was sent as a day. `key` resets the field when the address changes. */}
        <input
          key={filter.day}
          type="date"
          className={CONTROL}
          defaultValue={filter.day}
          onChange={(event) => {
            const value = event.target.value
            if (value === '' || /^20\d{2}-\d{2}-\d{2}$/.test(value)) go({ day: value })
          }}
        />
      </label>

      <label className="block">
        <span className={LABEL}>{labels.order}</span>
        <select
          className={CONTROL}
          value={filter.sort ?? ''}
          onChange={(event) => go({ sort: (event.target.value || null) as BookingFilter['sort'] })}
        >
          <option value="">{labels.orderDefault}</option>
          {BOOKING_SORTS.map((value) => (
            <option key={value} value={value}>
              {labels.orders[value]}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
