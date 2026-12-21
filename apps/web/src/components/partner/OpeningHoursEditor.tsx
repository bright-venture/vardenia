'use client'

import { useId } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import {
  DAY_ORDER,
  hasUsableHours,
  isValidTime,
  type DayKey,
  type OpeningHour,
} from '../../lib/hours'
import { ERROR_TEXT, HINT, INPUT, INPUT_ERROR, LINK, SECONDARY_BUTTON } from '../formStyles'

/**
 * A restaurant's opening hours, edited by its owner (restaurant booking, 4
 * December 2026): seven days in week order, as many rows per day as the
 * kitchen has sessions (lunch and dinner are two rows), a row removed with its
 * own button. A day with no row is closed.
 *
 * Times are 24-hour HH:MM, checked like the admin field (the same pattern as
 * Businesses validTime); a closing time before the opening time is fine, it is
 * a session past midnight. Controlled and pure: the parent keeps the array and
 * saves it, `value` rows keep whatever else they carry (a Payload row id), so
 * saving does not re-create rows.
 *
 * Row order in the array is not changed; rows are shown grouped by day.
 */

// The admin field's time rule and the usable-session test live in lib/hours,
// shared with the server's check (hooks/guardBookingHours).
export { hasUsableHours, isValidTime }

/**
 * Indexes of the rows that cannot be saved: a session whose opening or closing
 * time is missing or not 24-hour HH:MM. A "closed all day" row has no times to
 * check.
 */
export function openingHoursProblems(rows: readonly OpeningHour[]): number[] {
  const bad: number[] = []
  rows.forEach((row, index) => {
    if (row.closed) return
    if (!isValidTime(row.opens) || !isValidTime(row.closes)) bad.push(index)
  })
  return bad
}

// 2024-01-01 was a Monday.
const MONDAY = Date.UTC(2024, 0, 1)

export function OpeningHoursEditor({
  value,
  onChange,
  dir,
  error,
}: {
  value: OpeningHour[]
  onChange: (next: OpeningHour[]) => void
  dir: 'ltr' | 'rtl'
  /** A problem with the hours as a whole, shown under them. */
  error?: string
}) {
  const t = useTranslations('partnerDetails')
  const locale = useLocale()
  const base = useId()

  const dayName = (day: DayKey) =>
    new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
      new Date(MONDAY + DAY_ORDER.indexOf(day) * 86_400_000),
    )

  const edit = (index: number, change: Partial<OpeningHour>) =>
    onChange(value.map((row, i) => (i === index ? { ...row, ...change } : row)))

  return (
    <div>
      <ul className="partner-week mt-3">
        {DAY_ORDER.map((day) => {
          const rows = value
            .map((row, index) => ({ row, index }))
            .filter(({ row }) => row.day === day)
          return (
            <li key={day} className="border-ink-100 rounded-md border p-4">
              <p className="text-ink-900 text-sm font-semibold">{dayName(day)}</p>
              {rows.length === 0 ? <p className={HINT}>{t('hoursClosedDay')}</p> : null}
              <ul className="mt-2 space-y-2">
                {rows.map(({ row, index }) => (
                  <li
                    key={(row as { id?: string | null }).id ?? index}
                    className="flex flex-wrap items-center gap-3"
                  >
                    {row.closed ? (
                      <span className="text-ink-700 text-sm">{t('hoursClosedAllDay')}</span>
                    ) : (
                      <>
                        {(['opens', 'closes'] as const).map((field) => {
                          const text = row[field] ?? ''
                          const invalid = !isValidTime(text)
                          const id = `${base}-${index}-${field}`
                          return (
                            <span key={field} className="flex items-center gap-2">
                              <label htmlFor={id} className="text-ink-500 text-xs">
                                {field === 'opens' ? t('hoursOpens') : t('hoursCloses')}
                              </label>
                              <input
                                id={id}
                                data-field={field}
                                dir="ltr"
                                type="text"
                                inputMode="numeric"
                                autoComplete="off"
                                maxLength={5}
                                placeholder={field === 'opens' ? '09:00' : '23:00'}
                                className={`${INPUT} w-24 ${text !== '' && invalid ? INPUT_ERROR : ''}`}
                                {...(text !== '' && invalid
                                  ? {
                                      'aria-invalid': true,
                                      'aria-describedby': `${base}-time-hint`,
                                    }
                                  : {})}
                                value={text}
                                onChange={(e) => edit(index, { [field]: e.target.value })}
                              />
                            </span>
                          )
                        })}
                      </>
                    )}
                    <button
                      type="button"
                      data-remove-row=""
                      className={`${LINK} min-h-[44px] text-sm`}
                      onClick={() => onChange(value.filter((_, i) => i !== index))}
                    >
                      {t('hoursRemove')}
                    </button>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                data-add-day={day}
                className={`${SECONDARY_BUTTON} mt-3 px-4 py-2 text-xs`}
                onClick={() => onChange([...value, { day, opens: '', closes: '', closed: false }])}
              >
                {t('hoursAdd')}
              </button>
            </li>
          )
        })}
      </ul>
      <p id={`${base}-time-hint`} className={HINT} dir={dir}>
        {t('hoursTimeHint')}
      </p>
      {error ? (
        <p className={ERROR_TEXT} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
