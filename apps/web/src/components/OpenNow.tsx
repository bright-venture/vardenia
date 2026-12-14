'use client'

import { useEffect, useState } from 'react'
import { isOpenNow, type OpeningHour } from '../lib/hours'

/**
 * "Open now", worked out in the reader's browser, in Beirut time (lib/hours).
 *
 * The listing page and the cards are saved and served for up to a day
 * (14 December 2026, so a visit does not wake the server), and a page saved at
 * noon must not still say "Open now" at midnight. So the server sends the hours
 * and this decides, after the page has loaded, and again every minute.
 *
 * Nothing is drawn until then, so the saved page and the first render in the
 * browser match. `null` (no usable hours) draws nothing, as before.
 *
 * - `card`: only when open, in green (ListingCard).
 * - `page`: "Open now" or "Closed now" with a dot (the listing page masthead).
 */
export function OpenNow({
  hours,
  openLabel,
  closedLabel,
  variant,
}: {
  hours: OpeningHour[] | null | undefined
  openLabel: string
  closedLabel?: string
  variant: 'card' | 'page'
}) {
  const [open, setOpen] = useState<boolean | null>(null)

  useEffect(() => {
    const check = () => setOpen(isOpenNow(hours))
    check()
    const timer = window.setInterval(check, 60_000)
    return () => window.clearInterval(timer)
  }, [hours])

  if (open === null) return null

  if (variant === 'card') {
    if (!open) return null
    return (
      <span className="text-state-success inline-flex items-center gap-1.5 font-medium">
        <span aria-hidden className="bg-state-success size-1.5 rounded-full" />
        {openLabel}
      </span>
    )
  }

  // The dot is aria-hidden because the word beside it already says it. Colour
  // is never the only signal here.
  return (
    <span className="inline-flex items-center gap-2">
      <span
        aria-hidden
        className={`h-1.5 w-1.5 rounded-full ${open ? 'bg-state-success' : 'bg-cedar-100/50'}`}
      />
      {open ? openLabel : closedLabel}
    </span>
  )
}
