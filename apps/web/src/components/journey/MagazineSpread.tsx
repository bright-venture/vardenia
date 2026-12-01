'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Link } from '../../i18n/routing'

/**
 * A small magazine you can page through (the homepage and the magazine page).
 *
 * The pages are the All Lebanon issue's own (designer, 29 Nov 2026), from
 * public/magazine-pages/all-lebanon - the same files the issue viewer at
 * /magazine-places/view draws. The cover, the first eight pages, the back
 * cover. To show other pages, change the numbers below; keep an even count.
 */
const ISSUE = '/magazine-pages/all-lebanon/'
const PAGES: { src: string | null; alt: string }[] = [
  { src: ISSUE + '001.webp', alt: 'All Lebanon, the cover' },
  ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({
    src: `${ISSUE}${String(n).padStart(3, '0')}.webp`,
    alt: `All Lebanon, page ${n}`,
  })),
  { src: ISSUE + '200.webp', alt: 'All Lebanon, the back cover' },
]

/** Two pages per leaf: the front shows on the right, the back on the left once turned. */
const LEAVES = Array.from({ length: Math.ceil(PAGES.length / 2) }, (_, i) => ({
  front: PAGES[i * 2],
  back: PAGES[i * 2 + 1],
  number: i * 2 + 1,
}))

function Page({ page, number }: { page?: { src: string | null; alt: string }; number: number }) {
  if (!page) return <div className="vd-flip-page vd-flip-page-blank" />
  if (page.src) {
    return (
      <div className="vd-flip-page">
        <img
          src={page.src}
          alt={page.alt}
          width={925}
          height={1313}
          loading="lazy"
          decoding="async"
        />
      </div>
    )
  }
  const cover = number === 1
  return (
    <div className="vd-flip-page vd-flip-placeholder" data-cover={cover || undefined}>
      <span className="vd-flip-mark">Vardenia</span>
      <span className="vd-flip-label">{cover ? 'Cover' : `Page ${number}`}</span>
      <span className="vd-flip-note">Placeholder</span>
    </div>
  )
}

export function MagazineSpread({
  title,
  desktopIssueHref,
}: {
  title: string
  /** Undefined keeps the existing layout. Null shows the desktop caption without a link. */
  desktopIssueHref?: string | null
}) {
  const t = useTranslations()
  const featured = desktopIssueHref !== undefined
  const spreadTitle = featured ? 'All Lebanon' : title
  // How many leaves have been turned: 0 = closed on the cover, LEAVES.length = closed on the back.
  const [turned, setTurned] = useState(0)
  const last = LEAVES.length
  const state = turned === 0 ? 'front' : turned === last ? 'back' : 'open'

  const go = (step: number) => setTurned((t) => Math.min(last, Math.max(0, t + step)))

  const showing =
    state === 'front'
      ? t('magazine.frontCover')
      : state === 'back'
        ? t('magazine.backCover')
        : `${t('magazine.pagesLabel')} ${turned * 2}–${turned * 2 + 1}`

  return (
    <figure
      className="vd-magazine-spread-frame vd-flipbook"
      data-featured-spread={featured || undefined}
    >
      <div className="vd-flip-stage" dir="ltr" data-state={state}>
        <div
          className="vd-flip-book"
          role="group"
          aria-roledescription="magazine"
          aria-label={spreadTitle}
        >
          {LEAVES.map((leaf, i) => {
            const isTurned = i < turned
            return (
              <div
                key={leaf.number}
                className="vd-flip-leaf"
                data-turned={isTurned || undefined}
                // Unturned leaves stack with the first on top; turned ones with the last on top.
                style={{ zIndex: isTurned ? i + 1 : last - i }}
                onClick={() => go(isTurned ? -1 : 1)}
                aria-hidden="true"
              >
                <div className="vd-flip-face vd-flip-front">
                  <Page page={leaf.front} number={leaf.number} />
                </div>
                <div className="vd-flip-face vd-flip-back">
                  <Page page={leaf.back} number={leaf.number + 1} />
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <div className="vd-flip-controls" dir="ltr">
        <button
          type="button"
          aria-label={t('magazineViewer.prev')}
          onClick={() => go(-1)}
          disabled={turned === 0}
        >
          <ChevronLeft aria-hidden size={20} />
        </button>
        <p aria-live="polite">{showing}</p>
        <button
          type="button"
          aria-label={t('magazineViewer.next')}
          onClick={() => go(1)}
          disabled={turned === last}
        >
          <ChevronRight aria-hidden size={20} />
        </button>
      </div>
      {featured && desktopIssueHref ? (
        <figcaption className="vd-flip-caption">
          <Link href={desktopIssueHref}>{t('homeFinish.openIssue')}</Link>
        </figcaption>
      ) : null}
    </figure>
  )
}
