'use client'

import { useEffect, useId, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Camera } from 'lucide-react'
import { NOTICE_ERROR, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../formStyles'

/**
 * The photo step of the partner dashboard (8 December 2026, lib/partner-photos).
 *
 * Full screen, over the dashboard, while a listing of the owner's still lacks
 * its logo or main photo. "Add photos now" opens the phone upload page for it;
 * "Not now" closes the step for this visit only, so a restaurant answering a
 * booking request is never locked out. It comes back at the next sign-in
 * (PartnerLoginForm clears the flag) and in a new browser session.
 */

/** Set by "Not now" for this browser tab; cleared by a fresh sign-in. */
export const PHOTOS_NOT_NOW_KEY = 'vd-photos-not-now'

export interface PhotosStepListing {
  id: number
  name: string
}

export function PhotosStep({
  listings,
  locale,
}: {
  listings: readonly PhotosStepListing[]
  locale: string
}) {
  const t = useTranslations('partner.photosStep')
  const titleId = useId()
  // Hidden until the browser says whether "Not now" was pressed this visit,
  // so the step never flashes up and away on a dismissed visit.
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<number | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let dismissed = false
    try {
      dismissed = window.sessionStorage.getItem(PHOTOS_NOT_NOW_KEY) === '1'
    } catch {
      // Storage refused (private mode): show the step, "Not now" still closes it.
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the browser once, after hydration
    if (!dismissed && listings.length > 0) setOpen(true)
  }, [listings.length])

  if (!open) return null

  const notNow = () => {
    try {
      window.sessionStorage.setItem(PHOTOS_NOT_NOW_KEY, '1')
    } catch {
      // Closed for this page view only.
    }
    setOpen(false)
  }

  const addPhotos = async (businessId: number) => {
    setBusy(businessId)
    setError(false)
    try {
      const response = await fetch('/partner-data/photo-link', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ businessId, locale }),
        credentials: 'same-origin',
      })
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean
        url?: string
      } | null
      if (response.ok && body?.ok && typeof body.url === 'string') {
        window.location.assign(body.url)
        return
      }
      // Already done in another tab: nothing left to ask for.
      if (response.status === 409) {
        setOpen(false)
        return
      }
      setError(true)
    } catch {
      setError(true)
    }
    setBusy(null)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-photos-step
      className="bg-ink-900/60 fixed inset-0 z-50 grid place-items-center overflow-y-auto p-4"
    >
      <div className="bg-surface-base w-full max-w-lg rounded-md p-6 shadow-xl sm:p-8">
        <span
          aria-hidden
          className="bg-surface-sunken text-gold-700 grid size-12 place-items-center rounded-full"
        >
          <Camera className="size-6" strokeWidth={1.75} />
        </span>
        <h2 id={titleId} className="text-ink-900 mt-4 text-2xl">
          {t('title')}
        </h2>
        <p className="text-ink-700 mt-3 text-sm leading-relaxed">{t('body')}</p>

        {error ? (
          <p className={`${NOTICE_ERROR} mt-4`} role="alert">
            {t('error')}
          </p>
        ) : null}

        <div className="mt-6 flex flex-col gap-3">
          {listings.map((listing) => (
            <button
              key={listing.id}
              type="button"
              className={PRIMARY_BUTTON}
              disabled={busy !== null}
              onClick={() => void addPhotos(listing.id)}
            >
              {busy === listing.id
                ? t('opening')
                : listings.length > 1
                  ? t('addFor', { name: listing.name })
                  : t('add')}
            </button>
          ))}
          <button
            type="button"
            className={SECONDARY_BUTTON}
            disabled={busy !== null}
            onClick={notNow}
          >
            {t('notNow')}
          </button>
        </div>
        <p className="text-ink-500 mt-4 text-xs">{t('hint')}</p>
      </div>
    </div>
  )
}
