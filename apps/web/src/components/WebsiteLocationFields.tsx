'use client'

import { useTranslations } from 'next-intl'
import { WEBSITE_REGIONS } from '@vardenia/core/website-location'
import { ERROR_TEXT, HINT, INPUT, INPUT_ERROR, LABEL } from './formStyles'

/**
 * The website's region and town (core website-location, 18 December 2026),
 * as the partner branch form, the partner listing details and the
 * website-only form ask them. Both are filled by the Google place search
 * above; when Google gives none, the reader chooses the region and types the
 * town, and the form refuses to send without them.
 *
 * `note` is the line under a magazine listing's pin when it is not where the
 * magazine place is (lib/website-location-note). Only a note: nothing is
 * refused.
 */
export function WebsiteLocationFields({
  idPrefix,
  locale,
  region,
  town,
  onChange,
  errors = {},
  note = null,
  regionRequired = false,
}: {
  idPrefix: string
  locale: string
  region: string
  town: string
  onChange: (change: { region?: string; town?: string }) => void
  errors?: { region?: string; town?: string }
  note?: string | null
  /**
   * The branch form needs a region and a town (21 December 2026); the
   * listing's own details need neither.
   */
  regionRequired?: boolean
}) {
  const t = useTranslations('websiteLocation')
  const id = (name: string) => `${idPrefix}-${name}`
  const described = (name: 'region' | 'town', hint: boolean) =>
    [hint ? id(`${name}-hint`) : null, errors[name] ? id(`${name}-error`) : null]
      .filter(Boolean)
      .join(' ') || undefined

  return (
    <div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor={id('region')} className={LABEL}>
            {t('region')}
          </label>
          <select
            id={id('region')}
            className={`${INPUT} mt-1 ${errors.region ? INPUT_ERROR : ''}`}
            required={regionRequired}
            value={region}
            aria-invalid={errors.region ? true : undefined}
            aria-describedby={described('region', false)}
            onChange={(e) => onChange({ region: e.target.value })}
          >
            <option value="">{t('chooseRegion')}</option>
            {WEBSITE_REGIONS.map((r) => (
              <option key={r.slug} value={r.slug}>
                {locale === 'ar' ? r.ar : r.en}
              </option>
            ))}
          </select>
          {errors.region ? (
            <p id={id('region-error')} className={ERROR_TEXT}>
              {errors.region}
            </p>
          ) : null}
        </div>
        <div className="min-w-0">
          <label htmlFor={id('town')} className={LABEL}>
            {t('town')}
          </label>
          <input
            id={id('town')}
            className={`${INPUT} mt-1 ${errors.town ? INPUT_ERROR : ''}`}
            dir="auto"
            maxLength={80}
            required={regionRequired}
            value={town}
            aria-invalid={errors.town ? true : undefined}
            aria-describedby={described('town', true)}
            onChange={(e) => onChange({ town: e.target.value })}
          />
          <p id={id('town-hint')} className={HINT}>
            {t('townHint')}
          </p>
          {errors.town ? (
            <p id={id('town-error')} className={ERROR_TEXT}>
              {errors.town}
            </p>
          ) : null}
        </div>
      </div>
      {note ? (
        <p
          role="status"
          className="border-gold-300 bg-gold-100 text-ink-900 mt-3 rounded-md border px-3 py-2 text-sm"
        >
          {note}
        </p>
      ) : null}
    </div>
  )
}
