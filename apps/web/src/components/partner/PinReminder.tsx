import { MapPin } from 'lucide-react'
import { ButtonLink } from '../ui'
import type { PinGap } from '../../lib/partner-pin'

/**
 * The reminder at the top of the partner dashboard while a listing has no
 * place picked on Google Maps (lib/partner-pin). It stays until the place is
 * saved; the button opens the Address and map section of Listing details.
 * The layout passes the words, already in the reader's language.
 */
export function PinReminder({
  listings,
  title,
  text,
  action,
}: {
  listings: PinGap[]
  title: string
  /** The line naming the listing or listings. */
  text: string
  action: string
}) {
  const first = listings[0]
  if (!first) return null
  return (
    <section
      data-pin-reminder
      aria-labelledby="pin-reminder-title"
      className="border-gold-300 bg-gold-100 text-ink-900 mb-6 flex flex-col gap-3 rounded-md border p-4 sm:flex-row sm:items-center"
    >
      <MapPin aria-hidden className="text-ink-900 size-5 shrink-0" />
      <div className="flex-1">
        <h2 id="pin-reminder-title" className="text-base font-semibold">
          {title}
        </h2>
        <p className="mt-1 text-sm">{text}</p>
      </div>
      <ButtonLink
        href={`/partner/listing/details#listing-${first.id}-section-location`}
        variant="solid"
        size="md"
      >
        {action}
      </ButtonLink>
    </section>
  )
}
