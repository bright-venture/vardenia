import { MapPin } from 'lucide-react'
import { getTranslations } from 'next-intl/server'
import { ButtonLink } from '../ui'
import type { PinGap } from '../../lib/partner-pin'

/**
 * The reminder at the top of the partner dashboard while a listing has no
 * place picked on Google Maps (lib/partner-pin). It stays until the place is
 * saved; the button opens the Address and map section of Listing details.
 */
export async function PinReminder({ listings }: { listings: PinGap[] }) {
  if (listings.length === 0) return null
  const t = await getTranslations('partner')
  const first = listings[0]!
  const names = listings.map((listing) => listing.name).join(', ')
  return (
    <section
      data-pin-reminder
      aria-labelledby="pin-reminder-title"
      className="border-gold-300 bg-gold-100 text-ink-900 mb-6 flex flex-col gap-3 rounded-md border p-4 sm:flex-row sm:items-center"
    >
      <MapPin aria-hidden className="text-ink-900 size-5 shrink-0" />
      <div className="flex-1">
        <h2 id="pin-reminder-title" className="text-base font-semibold">
          {t('pinReminderTitle')}
        </h2>
        <p className="mt-1 text-sm">
          {listings.length > 1
            ? t('pinReminderMany', { names })
            : t('pinReminderOne', { name: first.name })}
        </p>
      </div>
      <ButtonLink
        href={`/partner/listing/details#listing-${first.id}-section-location`}
        variant="solid"
        size="md"
      >
        {t('pinReminderAction')}
      </ButtonLink>
    </section>
  )
}
