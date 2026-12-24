'use client'

import { useId } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import {
  LAST_BOOKING_CHOICES,
  lastBookingOf,
  type DurationMode,
  type LastBookingMinutes,
} from '@vardenia/core/restaurant-booking'
import type { Locale } from '@vardenia/i18n'
import { durationLabel } from '../../lib/booking-form'
import { ERROR_TEXT, HINT, INPUT, INPUT_ERROR, LABEL } from '../formStyles'

/**
 * A restaurant owner's own booking settings (restaurant booking, 4 December
 * 2026): how many hours before a booking a guest may still cancel, and how
 * long a table is held. Whether the listing takes bookings at all is shown,
 * not edited: the admin switches it (7 December 2026). A hotel's or guest
 * house's owner sees the notice alone (`noticeOnly`, Task 12b).
 *
 * Only the keys core PARTNER_EDITABLE_BOOKING_KEYS lets an owner write. It never shows or sends `autoConfirm` (or capacity): those stay with
 * the team, and the guard refuses them from an owner anyway.
 *
 * Controlled: the parent keeps the values and sends them with the rest of the
 * listing (ListingDetailsForm).
 */

export interface BookingSettingsValue {
  enabled: boolean
  /** Whole hours, 0 to 72; null when left empty. */
  cancellationNoticeHours: number | null
  durationMode: DurationMode
  /** How long before closing the last booking may start (restaurants, nightlife). */
  lastBookingMinutes: LastBookingMinutes
  /** Minutes; the field is shown in whole hours. */
  leadTimeMinutes: number | null
}

export function BookingSettings({
  enabled,
  noticeHours,
  durationMode,
  lastBookingMinutes,
  leadTimeMinutes,
  onChange,
  error,
  leadError,
  noticeOnly = false,
}: {
  enabled: boolean
  noticeHours: number | null
  durationMode: DurationMode
  lastBookingMinutes: LastBookingMinutes
  leadTimeMinutes: number | null
  onChange: (next: BookingSettingsValue) => void
  /** The notice field's problem, shown beside it. */
  error?: string
  /** The lead time field's problem, shown beside it. */
  leadError?: string
  /**
   * A hotel or guest house (Task 12b): the cancellation notice only. The
   * booking switch and the table duration stay a restaurant's.
   */
  noticeOnly?: boolean
}) {
  const t = useTranslations('partnerDetails')
  const locale = useLocale() as Locale
  const base = useId()
  const noticeId = `${base}-notice`
  const current: BookingSettingsValue = {
    enabled,
    cancellationNoticeHours: noticeHours,
    durationMode,
    lastBookingMinutes,
    leadTimeMinutes,
  }
  const lastId = `${base}-last`
  const leadId = `${base}-lead`
  const leadDescribed = [`${leadId}-hint`, leadError ? `${leadId}-error` : null]
    .filter(Boolean)
    .join(' ')
  const described = [`${noticeId}-hint`, error ? `${noticeId}-error` : null]
    .filter(Boolean)
    .join(' ')

  return (
    <div className="mt-4 space-y-5">
      {/* Booking on or off is the admin's switch (7 December 2026): the owner
          is told which, never offered a checkbox. */}
      {noticeOnly ? null : (
        <p className="text-ink-900 text-sm" data-booking-status={enabled ? 'on' : 'off'}>
          {t(enabled ? 'bookingStatusOn' : 'bookingStatusOff')}
        </p>
      )}

      <div className="min-w-0 sm:max-w-xs">
        <label htmlFor={noticeId} className={LABEL}>
          {t('bookingNoticeHours')}
        </label>
        <input
          id={noticeId}
          type="number"
          inputMode="numeric"
          dir="ltr"
          min={0}
          max={72}
          step={1}
          autoComplete="off"
          className={`${INPUT} mt-1 ${error ? INPUT_ERROR : ''}`}
          aria-describedby={described}
          {...(error ? { 'aria-invalid': true } : {})}
          value={noticeHours ?? ''}
          onChange={(e) => {
            const raw = e.target.value.trim()
            if (raw === '') return onChange({ ...current, cancellationNoticeHours: null })
            const n = Number(raw)
            if (Number.isFinite(n)) onChange({ ...current, cancellationNoticeHours: n })
          }}
        />
        <p id={`${noticeId}-hint`} className={HINT}>
          {t('bookingNoticeHint')}
        </p>
        {error ? (
          <p id={`${noticeId}-error`} className={ERROR_TEXT}>
            {error}
          </p>
        ) : null}
      </div>

      <div className="min-w-0 sm:max-w-xs">
        <label htmlFor={leadId} className={LABEL}>
          {t('bookingLeadTime')}
        </label>
        <input
          id={leadId}
          type="number"
          inputMode="decimal"
          dir="ltr"
          min={0}
          max={24}
          step={0.5}
          autoComplete="off"
          className={`${INPUT} mt-1 ${leadError ? INPUT_ERROR : ''}`}
          aria-describedby={leadDescribed}
          {...(leadError ? { 'aria-invalid': true } : {})}
          value={leadTimeMinutes === null ? '' : leadTimeMinutes / 60}
          onChange={(e) => {
            const raw = e.target.value.trim()
            if (raw === '') return onChange({ ...current, leadTimeMinutes: null })
            const hours = Number(raw)
            if (Number.isFinite(hours)) {
              onChange({ ...current, leadTimeMinutes: Math.round(hours * 60) })
            }
          }}
        />
        <p id={`${leadId}-hint`} className={HINT}>
          {t('bookingLeadTimeHint')}
        </p>
        {leadError ? (
          <p id={`${leadId}-error`} className={ERROR_TEXT}>
            {leadError}
          </p>
        ) : null}
      </div>

      {noticeOnly ? null : (
        <div className="min-w-0 sm:max-w-xs">
          <label htmlFor={lastId} className={LABEL}>
            {t('bookingLast')}
          </label>
          <select
            id={lastId}
            className={`${INPUT} mt-1`}
            aria-describedby={`${lastId}-hint`}
            value={lastBookingMinutes}
            onChange={(e) =>
              onChange({ ...current, lastBookingMinutes: lastBookingOf(e.target.value) })
            }
          >
            {LAST_BOOKING_CHOICES.map((minutes) => (
              <option key={minutes} value={minutes}>
                {durationLabel(minutes, locale)}
              </option>
            ))}
          </select>
          <p id={`${lastId}-hint`} className={HINT}>
            {t('bookingLastHint')}
          </p>
        </div>
      )}

      {noticeOnly ? null : (
        <fieldset>
          <legend className={LABEL}>{t('bookingDuration')}</legend>
          <div className="mt-1 flex flex-wrap gap-x-6">
            {(
              [
                ['2h', t('bookingDuration2h')],
                ['open', t('bookingDurationOpen')],
              ] as const
            ).map(([value, text]) => (
              <label
                key={value}
                className="text-ink-900 flex min-h-[44px] items-center gap-2 text-sm"
              >
                <input
                  type="radio"
                  name={`${base}-duration`}
                  value={value}
                  checked={durationMode === value}
                  onChange={() => onChange({ ...current, durationMode: value })}
                />
                {text}
              </label>
            ))}
          </div>
          <p className={HINT}>{t('bookingDurationHint')}</p>
        </fieldset>
      )}
    </div>
  )
}
