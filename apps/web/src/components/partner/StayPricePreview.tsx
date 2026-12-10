'use client'

import { useId, useState } from 'react'
import { useTranslations } from 'next-intl'
import { formatUsd } from '@vardenia/core/price-quote'
import { isLocale, type Locale } from '@vardenia/i18n'
import { dateLocale } from '../../lib/beirut'
import type { StayDraft } from '../../lib/partner-listing-edit'
import { nextThursday, stayPreview } from '../../lib/stay-preview'
import { HINT, INPUT, LABEL } from '../formStyles'

/**
 * "Check your prices" (10 December 2026): the owner tries a stay and sees,
 * night by night with the day of the week, what a guest would pay with the
 * prices in the form above. Nothing is saved. See lib/stay-preview.
 */
export function StayPricePreview({ draft, locale }: { draft: StayDraft; locale: string }) {
  const t = useTranslations('partnerDetails')
  const ids = useId()
  const [checkIn, setCheckIn] = useState(() => nextThursday(new Date().toISOString().slice(0, 10)))
  const [nights, setNights] = useState(3)
  const [guests, setGuests] = useState(() => {
    const included = Number(draft.includedGuests)
    return Number.isInteger(included) && included >= 1 ? included : 2
  })
  const [packageKey, setPackageKey] = useState('')

  const known = draft.packages.some((row) => row.key === packageKey) ? packageKey : ''
  const preview = /^\d{4}-\d{2}-\d{2}$/.test(checkIn)
    ? stayPreview(draft, { checkIn, nights, guests, ...(known ? { packageKey: known } : {}) })
    : null

  const tag = dateLocale(isLocale(locale) ? (locale as Locale) : 'en')
  const day = (iso: string) =>
    new Intl.DateTimeFormat(tag, {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${iso}T00:00:00Z`))
  const usd = (value: number) => `\u2066${formatUsd(value)}\u2069`

  return (
    <div className="bg-surface-sunken mt-8 rounded-md p-5">
      <p className="text-ink-900 text-sm font-semibold">{t('previewTitle')}</p>
      <p className={HINT}>{t('previewHint')}</p>

      <div className="mt-4 grid gap-4 sm:grid-cols-4">
        <div>
          <label className={LABEL} htmlFor={`${ids}-in`}>
            {t('previewArrival')}
          </label>
          <input
            id={`${ids}-in`}
            type="date"
            dir="ltr"
            value={checkIn}
            onChange={(e) => setCheckIn(e.target.value)}
            className={`mt-1.5 ${INPUT}`}
          />
        </div>
        <div>
          <label className={LABEL} htmlFor={`${ids}-nights`}>
            {t('previewNights')}
          </label>
          <select
            id={`${ids}-nights`}
            value={nights}
            onChange={(e) => setNights(Number(e.target.value))}
            className={`mt-1.5 ${INPUT}`}
          >
            {Array.from({ length: 14 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={LABEL} htmlFor={`${ids}-guests`}>
            {t('previewGuests')}
          </label>
          <select
            id={`${ids}-guests`}
            value={guests}
            onChange={(e) => setGuests(Number(e.target.value))}
            className={`mt-1.5 ${INPUT}`}
          >
            {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={LABEL} htmlFor={`${ids}-price`}>
            {t('previewPrice')}
          </label>
          <select
            id={`${ids}-price`}
            value={known}
            onChange={(e) => setPackageKey(e.target.value)}
            className={`mt-1.5 ${INPUT}`}
          >
            <option value="">{t('previewNightlyOption')}</option>
            {draft.packages
              .filter((row) => row.label.trim() !== '')
              .map((row) => (
                <option key={row.key} value={row.key}>
                  {row.label}
                </option>
              ))}
          </select>
        </div>
      </div>

      <div className="mt-5" aria-live="polite">
        {!preview ? null : !preview.ok ? (
          <p className="text-ink-700 text-sm">
            {preview.reason === 'below-min-nights'
              ? t('previewBelowMin', { count: Number(draft.minNights) || 1 })
              : preview.reason === 'above-max-guests'
                ? t('previewAboveMax', { count: Number(draft.maxGuests) || 0 })
                : preview.reason === 'package-nights'
                  ? t('previewPackageNights')
                  : preview.reason === 'package-arrival-day'
                    ? t('previewPackageArrival')
                    : preview.reason === 'package-dates'
                      ? t('previewPackageDates')
                      : t('previewNoPrice')}
          </p>
        ) : (
          <>
            <ul className="border-ink-100 divide-ink-100 divide-y border-y text-sm">
              {preview.nights.map((night) => (
                <li key={night.day} className="flex items-baseline justify-between gap-4 py-2">
                  <span className="text-ink-900">
                    {day(night.day)}
                    <span className="text-ink-500">
                      {' · '}
                      {night.rate === 'weekend'
                        ? t('previewRateWeekend')
                        : night.rate === 'season'
                          ? night.seasonLabel || t('previewRateSeason')
                          : t('previewRateNormal')}
                    </span>
                  </span>
                  <span className="text-ink-900 tabular-nums">{usd(night.price)}</span>
                </li>
              ))}
              {preview.package ? (
                <li className="flex items-baseline justify-between gap-4 py-2">
                  <span dir="auto" className="text-ink-900">
                    {preview.package.label}
                  </span>
                  <span className="text-ink-900 tabular-nums">{usd(preview.package.amount)}</span>
                </li>
              ) : null}
              {preview.extra ? (
                <li className="flex items-baseline justify-between gap-4 py-2">
                  <span className="text-ink-900">
                    {t('previewExtra', {
                      guests: preview.extra.guests,
                      nights: preview.extra.nights,
                      fee: usd(preview.extra.fee),
                    })}
                  </span>
                  <span className="text-ink-900 tabular-nums">{usd(preview.extra.amount)}</span>
                </li>
              ) : null}
              {preview.cleaningFee !== null ? (
                <li className="flex items-baseline justify-between gap-4 py-2">
                  <span className="text-ink-900">{t('previewCleaning')}</span>
                  <span className="text-ink-900 tabular-nums">{usd(preview.cleaningFee)}</span>
                </li>
              ) : null}
              <li className="flex items-baseline justify-between gap-4 py-2 font-semibold">
                <span className="text-ink-900">{t('previewTotal')}</span>
                <span className="text-ink-900 tabular-nums">{usd(preview.total)}</span>
              </li>
            </ul>
            {preview.emptyNights.length > 0 ? (
              <p className="text-ink-700 mt-3 text-sm">
                {t('previewEmpty', { days: preview.emptyNights.map(day).join(', ') })}
              </p>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}
