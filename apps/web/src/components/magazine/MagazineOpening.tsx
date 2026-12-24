'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLinkStatus } from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import { getPathname } from '../../i18n/routing'

/** A page that answers faster than this never shows the screen, so it does not flash. */
export const SHOW_AFTER_MS = 250
/** From here on the wait is not normal, so the reader is told and offered another try. */
export const SLOW_AFTER_MS = 10_000

/** The magazine's front page and its issues; not /magazine-places, which is a form. */
export function opensMagazine(href: string): boolean {
  const path = href.split(/[#?]/)[0] ?? ''
  return path === '/magazine' || path.startsWith('/magazine/issues/')
}

/**
 * The magazine's loading screen, shown from the click until the page arrives.
 * Goes inside a `Link`; it draws nothing for a link that leads elsewhere.
 *
 * # Why not a loading.tsx (24 December 2026)
 *
 * On 23 December a new copy of the server took 9 to 14 seconds to start for
 * about one request in 85, and a click on a magazine link showed nothing in
 * that time. A `loading.tsx` would not have helped, and would have cost
 * something:
 *
 *  - Next can only paint it at the click if the link was prefetched, and
 *    prefetching is off (i18n/routing). Without it, the skeleton comes from the
 *    same slow server as the page.
 *  - It sends the response head before the page runs, so a missing issue
 *    answers 200 instead of 404. The directory's was removed for that.
 *
 * The link itself knows it is waiting (`useLinkStatus`), with no request.
 */
export function MagazineOpening({ href }: { href: string }) {
  const { pending } = useLinkStatus()
  return pending && opensMagazine(href) ? <OpeningScreen href={href} /> : null
}

function OpeningScreen({ href }: { href: string }) {
  const t = useTranslations()
  const locale = useLocale()
  const [stage, setStage] = useState<'waiting' | 'shown' | 'slow'>('waiting')

  useEffect(() => {
    const show = window.setTimeout(() => setStage('shown'), SHOW_AFTER_MS)
    const slow = window.setTimeout(() => setStage('slow'), SLOW_AFTER_MS)
    return () => {
      window.clearTimeout(show)
      window.clearTimeout(slow)
    }
  }, [])

  if (stage === 'waiting') return null

  // Under the header (z-50), which stays usable: another link there cancels this one.
  return createPortal(
    <div
      className="bg-surface-base fixed inset-0 z-40 flex flex-col items-center justify-center gap-6 px-6 text-center"
      // A portal's events still bubble to the Link around it in React, which
      // would start the same navigation again on every tap here.
      onClick={(event) => event.stopPropagation()}
    >
      {/* A closed cover, in the proportions of the printed ones. */}
      <div
        aria-hidden
        className="bg-surface-sunken border-ink-100 aspect-[3/4] w-36 animate-pulse border motion-reduce:animate-none"
      />
      <div role="status" className="flex max-w-sm flex-col gap-2">
        <p className="font-display text-ink-900 text-2xl">{t('magazine.opening')}</p>
        {stage === 'slow' ? (
          <p className="text-ink-500 text-base">{t('magazine.openingSlow')}</p>
        ) : null}
      </div>
      {stage === 'slow' ? (
        // A plain link on purpose: a full page load, not the request that is stuck.
        <a
          href={getPathname({
            locale: locale as Parameters<typeof getPathname>[0]['locale'],
            href,
          })}
          className="border-ink-900 text-ink-900 inline-flex min-h-11 items-center rounded-md border px-5 text-sm font-semibold"
        >
          {t('errorPage.tryAgain')}
        </a>
      ) : null}
    </div>,
    document.body,
  )
}
