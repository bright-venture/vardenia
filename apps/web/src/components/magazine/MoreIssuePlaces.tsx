'use client'

import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { Locale } from '@vardenia/i18n'
import type { ListingSummary } from '../../lib/listings'
import { Button } from '../ui/Button'

// The card's code is fetched with the places, so the page does not carry it.
const loadGrid = () => import('../ListingGrid').then((module) => module.ListingGrid)
const ListingGrid = dynamic(loadGrid)

/**
 * "Show all" under a region of an issue: fetches the region's other places and
 * draws them as the same grid (app/read/issue/[slug]/places).
 */
export function MoreIssuePlaces({
  issue,
  region,
  count,
  locale,
  titleId,
}: {
  issue: string
  region: string
  /** All the region's places, the ones already shown included. */
  count: number
  locale: Locale
  /** The region's heading, read with the button. */
  titleId: string
}) {
  const t = useTranslations('magazine')
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [places, setPlaces] = useState<ListingSummary[] | null>(null)
  const grid = useRef<HTMLDivElement>(null)

  // The button goes away, so the keyboard continues at the first new place.
  useEffect(() => {
    if (places) grid.current?.focus({ preventScroll: true })
  }, [places])

  async function show() {
    if (state === 'loading') return
    setState('loading')
    try {
      const [response] = await Promise.all([
        fetch(`/read/issue/${encodeURIComponent(issue)}/places/${locale}/${region}`),
        loadGrid(),
      ])
      const body = (await response.json()) as { ok: boolean; places?: ListingSummary[] }
      if (!response.ok || !body.ok || !body.places) throw new Error('places unavailable')
      setPlaces(body.places)
    } catch {
      setState('error')
    }
  }

  if (places) {
    return (
      <div ref={grid} tabIndex={-1} className="mt-8 outline-none sm:mt-10">
        <ListingGrid listings={places} locale={locale} empty="" kind="directory" />
      </div>
    )
  }

  return (
    <div className="mt-8 flex flex-col items-center gap-3 sm:mt-10">
      <Button
        variant="outline"
        onClick={show}
        aria-describedby={titleId}
        aria-busy={state === 'loading'}
      >
        {state === 'loading' ? t('loadingPlaces') : t('showAllPlaces', { count })}
      </Button>
      <p role="alert" className="text-state-danger text-sm empty:hidden">
        {state === 'error' ? t('placesFailed') : null}
      </p>
    </div>
  )
}
