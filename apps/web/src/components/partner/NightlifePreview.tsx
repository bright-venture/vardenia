'use client'

import { useId, useState } from 'react'
import { useTranslations } from 'next-intl'
import { formatUsd } from '@vardenia/core/price-quote'
import type { EventNightRow, NightlifeDraft, OpeningHourRow } from '../../lib/partner-listing-edit'
import { nightlifePreview, type PackageProblem } from '../../lib/nightlife-preview'
import { beirutDate } from '../../lib/beirut'
import { HINT, INPUT, LABEL } from '../formStyles'

/**
 * "Check what guests see" (24 December 2026): the owner tries a night, a table
 * type and a number of guests, and sees which packages a guest is offered, why
 * the others are not, and the total. Nothing is saved. See lib/nightlife-preview.
 */
export function NightlifePreview({
  value,
  eventNights,
  openingHours,
}: {
  value: NightlifeDraft
  eventNights: EventNightRow[]
  openingHours: OpeningHourRow[]
}) {
  const t = useTranslations('partnerDetails')
  const n = useTranslations('nightlife')
  const ids = useId()
  const [night, setNight] = useState(() => beirutDate())
  const [table, setTable] = useState('')
  const [guests, setGuests] = useState(2)
  const [pack, setPack] = useState('')
  const [extra, setExtra] = useState('')

  const preview = /^\d{4}-\d{2}-\d{2}$/.test(night)
    ? nightlifePreview(value, eventNights, openingHours, {
        night,
        guests,
        table,
        package: pack,
        extra,
      })
    : null

  const usd = (amount: number) => `\u2066${formatUsd(amount)}\u2069`
  const per = (price: number, unit: string) =>
    unit === 'per-guest'
      ? n('pricePerGuest', { price: usd(price) })
      : unit === 'per-table'
        ? n('pricePerTable', { price: usd(price) })
        : usd(price)
  const why = (problem: PackageProblem): string => {
    switch (problem.kind) {
      case 'incomplete':
        return t('nlCheckIncomplete')
      case 'off':
        return t('nlCheckOff')
      case 'gone':
        return t('nlCheckGone')
      case 'nights':
        return t('nlCheckNights', { names: problem.names.join(', ') })
      case 'tables':
        return t('nlCheckTables', { names: problem.names.join(', ') })
      case 'min':
        return t('nlCheckMin', { count: problem.count })
      case 'max':
        return t('nlCheckMax', { count: problem.count })
    }
  }

  const tables = preview?.tables ?? []
  const chosen = preview?.packages.some((row) => row.id === pack && !row.problem) ? pack : ''

  return (
    <div className="bg-surface-sunken mt-8 rounded-md p-5">
      <p className="text-ink-900 text-sm font-semibold">{t('nlCheckTitle')}</p>
      <p className={HINT}>{t('nlCheckHint')}</p>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <label className={LABEL} htmlFor={`${ids}-night`}>
            {t('nlCheckNight')}
          </label>
          <input
            id={`${ids}-night`}
            type="date"
            dir="ltr"
            value={night}
            onChange={(e) => setNight(e.target.value)}
            className={`mt-1.5 ${INPUT}`}
          />
        </div>
        {tables.length > 0 ? (
          <div>
            <label className={LABEL} htmlFor={`${ids}-table`}>
              {n('tableType')}
            </label>
            <select
              id={`${ids}-table`}
              value={tables.some((row) => row.id === table) ? table : tables[0]?.id}
              onChange={(e) => setTable(e.target.value)}
              className={`mt-1.5 ${INPUT}`}
            >
              {tables.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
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
            {Array.from({ length: 20 }, (_, i) => i + 1).map((count) => (
              <option key={count} value={count}>
                {count}
              </option>
            ))}
          </select>
        </div>
      </div>

      {preview?.event ? (
        <p className="text-ink-700 mt-4 text-sm">
          <bdi>{preview.event}</bdi>
        </p>
      ) : null}

      {!preview ? null : preview.blocked ? (
        <p role="status" className="text-ink-900 mt-4 text-sm">
          {preview.blocked === 'night-closed'
            ? t('nlCheckNightClosed')
            : preview.blocked === 'day-closed'
              ? t('nlCheckDayClosed')
              : t('nlCheckSeats', { count: guests })}
        </p>
      ) : (
        <>
          <fieldset className="mt-5">
            <legend className={LABEL}>{t('nlPackages')}</legend>
            <ul className="border-ink-100 divide-ink-100 mt-2 divide-y border-y text-sm">
              <li>
                <label className="flex min-h-[44px] items-center gap-3 py-2">
                  <input
                    type="radio"
                    name={`${ids}-package`}
                    checked={chosen === ''}
                    onChange={() => setPack('')}
                  />
                  <span className="text-ink-900">{n('tableOnly')}</span>
                </label>
              </li>
              {preview.packages.map((row) => (
                <li key={row.id}>
                  <label className="flex min-h-[44px] items-center gap-3 py-2">
                    <input
                      type="radio"
                      name={`${ids}-package`}
                      disabled={row.problem !== null}
                      checked={chosen === row.id}
                      onChange={() => setPack(row.id)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className={`block ${row.problem ? 'text-ink-500' : 'text-ink-900'}`}>
                        {/* bdi, not dir="auto": a Latin name stays beside its button in Arabic. */}
                        <bdi>{row.name || t('nlName')}</bdi>
                      </span>
                      {row.problem ? (
                        <span className="text-ink-700 block">{why(row.problem)}</span>
                      ) : null}
                    </span>
                    {row.price !== null && !row.problem ? (
                      <span className="text-ink-900 tabular-nums">{per(row.price, row.unit)}</span>
                    ) : null}
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>

          {preview.extras.length > 0 ? (
            <div className="mt-4">
              <label className={LABEL} htmlFor={`${ids}-extra`}>
                {t('nlExtras')}
              </label>
              <select
                id={`${ids}-extra`}
                value={preview.extras.some((row) => row.id === extra) ? extra : ''}
                onChange={(e) => setExtra(e.target.value)}
                className={`mt-1.5 ${INPUT}`}
              >
                <option value="">{n('noExtra')}</option>
                {preview.extras.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="mt-5" aria-live="polite">
            {preview.lines.length === 0 ? (
              <p className="text-ink-700 text-sm">{n('tableOnlyNote')}</p>
            ) : (
              <ul className="border-ink-100 divide-ink-100 divide-y border-y text-sm">
                {preview.lines.map((line, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-4 py-2">
                    <span className="text-ink-900">
                      <bdi>{line.name}</bdi>
                      <span className="text-ink-500">
                        {' · '}
                        {per(line.price, line.unit)}
                        {line.unit === 'per-guest' ? ` × ${guests}` : ''}
                      </span>
                    </span>
                    <span className="text-ink-900 tabular-nums">{usd(line.amount)}</span>
                  </li>
                ))}
                <li className="flex items-baseline justify-between gap-4 py-2 font-semibold">
                  <span className="text-ink-900">{t('previewTotal')}</span>
                  <span className="text-ink-900 tabular-nums">{usd(preview.total)}</span>
                </li>
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  )
}
