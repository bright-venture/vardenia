'use client'

import { useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'

export function BookingPeriods({
  upcoming,
  past,
  upcomingCount,
  pastCount,
}: {
  upcoming: ReactNode
  past: ReactNode
  upcomingCount: number
  pastCount: number
}) {
  const t = useTranslations('account')
  const [history, setHistory] = useState(false)
  if (!upcomingCount || !pastCount) return upcomingCount ? upcoming : past
  return (
    <div className="reader-periods">
      <div className="reader-period" role="group" aria-label={t('bookings')}>
        <button type="button" aria-pressed={!history} onClick={() => setHistory(false)}>
          {t('upcoming')} <span>{upcomingCount}</span>
        </button>
        <button type="button" aria-pressed={history} onClick={() => setHistory(true)}>
          {t('past')} <span>{pastCount}</span>
        </button>
      </div>
      {history ? past : upcoming}
    </div>
  )
}
