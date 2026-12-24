import { useTranslations } from 'next-intl'
import type { BillChange } from '@vardenia/core/nightlife'

/** "Booked at $145.00 · Package not taken", under a bill that is not the booked price. */
export function BillChangeLine({
  change,
  money,
  className = '',
}: {
  change: BillChange | null
  money: (value: number) => string
  className?: string
}) {
  const t = useTranslations('billChange')
  if (!change) return null
  return (
    <p className={`text-ink-500 text-sm ${className}`} data-bill-change="">
      {t('bookedAt', { amount: money(change.booked) })}
      {change.reason ? (
        <>
          {' · '}
          <bdi>{change.note ?? t(`reason.${change.reason}`)}</bdi>
        </>
      ) : null}
    </p>
  )
}
