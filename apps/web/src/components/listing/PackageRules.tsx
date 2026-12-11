'use client'

import { useLocale, useTranslations } from 'next-intl'
import { isLocale } from '@vardenia/i18n'
import { dateLocale } from '../../lib/beirut'

/** A package's optional rules (10 December 2026); null means no rule. */
export interface PackageRuleValues {
  nights: number | null
  /** 0 Sunday ... 6 Saturday. */
  arrivalDay: number | null
  availableFrom: string | null
  availableTo: string | null
}

/** "Sunday" ... "Saturday" in the reader's language. 2026-12-13 is a Sunday. */
export function weekdayName(day: number, tag: string): string {
  return new Intl.DateTimeFormat(tag, { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2026, 11, 13 + day)),
  )
}

/**
 * A package's conditions in one line, e.g. "Exactly 2 nights · Arriving on
 * Friday · From 1 Jan 2027 to 15 Mar 2027". Nothing when it has no rules.
 * Shown to guests (listing page, booking box) and to the owner.
 */
export function PackageRules({
  rules,
  className,
  id,
}: {
  rules: PackageRuleValues
  className?: string
  id?: string
}) {
  const t = useTranslations('packageRules')
  const locale = useLocale()
  const tag = dateLocale(isLocale(locale) ? locale : 'en')
  const day = (iso: string) =>
    new Intl.DateTimeFormat(tag, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${iso}T00:00:00Z`))

  const parts: string[] = []
  if (rules.nights !== null) {
    parts.push(rules.nights === 1 ? t('oneNight') : t('nights', { nights: rules.nights }))
  }
  if (rules.arrivalDay !== null)
    parts.push(t('arrival', { day: weekdayName(rules.arrivalDay, tag) }))
  if (rules.availableFrom && rules.availableTo) {
    parts.push(t('between', { from: day(rules.availableFrom), to: day(rules.availableTo) }))
  } else if (rules.availableFrom) {
    parts.push(t('from', { from: day(rules.availableFrom) }))
  } else if (rules.availableTo) {
    parts.push(t('until', { to: day(rules.availableTo) }))
  }
  if (parts.length === 0) return null
  return (
    <p id={id} className={className}>
      {parts.join(' · ')}
    </p>
  )
}
