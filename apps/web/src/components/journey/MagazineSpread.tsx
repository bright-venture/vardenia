'use client'

import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

const ISSUE = '/magazine-pages/all-lebanon/'
const PAGES: { src: string | null; alt: string }[] = [
  { src: ISSUE + '001.webp', alt: 'All Lebanon, the cover' },
  ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({
    src: `${ISSUE}${String(n).padStart(3, '0')}.webp`,
    alt: `All Lebanon, page ${n}`,
  })),
  { src: ISSUE + '200.webp', alt: 'All Lebanon, the back cover' },
]

const BOOKLET_PAGES = Array.from({ length: 20 }, (_, i) => ({
  src: `/booklet/${String(i + 1).padStart(2, '0')}.webp`,
  alt: '',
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

export function MagazineSpread({ title, booklet = false }: { title: string; booklet?: boolean }) {
  const t = useTranslations()
  const pages = booklet ? BOOKLET_PAGES : PAGES
  // Start on the front cover. Each turn reveals the back of one leaf and the front of the next.
  const [turned, setTurned] = useState(0)
  const [requested, setRequested] = useState(0)
  const book = useRef<HTMLDivElement>(null)
  const last = Math.ceil(pages.length / 2)
  const state = turned === 0 ? 'front' : turned === last ? 'back' : 'open'

  // Honor repeated taps in order, allowing the current sheet to settle first.
  useEffect(() => {
    if (!booklet || requested === turned || !book.current) return
    let cancelled = false
    const transitions = book.current.getAnimations({ subtree: true })
    Promise.allSettled(transitions.map((animation) => animation.finished)).then(() => {
      if (!cancelled) setTurned(turned + Math.sign(requested - turned))
    })
    return () => {
      cancelled = true
    }
  }, [booklet, requested, turned])

  const position = booklet ? requested : turned
  const go = (step: number) => {
    const update = booklet ? setRequested : setTurned
    update((position) => Math.min(last, Math.max(0, position + step)))
  }

  const showing =
    state === 'front'
      ? t('magazine.frontCover')
      : state === 'back'
        ? t('magazine.backCover')
        : `${t('magazine.pagesLabel')} ${turned * 2}–${turned * 2 + 1}`

  return (
    <figure
      className="vd-magazine-spread-frame vd-flipbook"
      data-featured-spread={booklet || undefined}
    >
      <div className="vd-flip-stage" dir="ltr" data-state={state}>
        <div ref={book} className="vd-flip-book" role="group" aria-label={title}>
          {Array.from({ length: last }, (_, i) => {
            const front = i * 2
            const isTurned = i < turned
            return (
              <div
                key={front}
                className="vd-flip-leaf"
                data-turned={isTurned || undefined}
                // Unturned leaves stack with the first on top; turned ones with the last on top.
                style={
                  {
                    ...(booklet
                      ? { '--right-depth': last - i - 1, '--left-depth': i }
                      : { zIndex: isTurned ? i + 1 : last - i }),
                  } as CSSProperties
                }
                onClick={() => go(isTurned ? -1 : 1)}
                aria-hidden="true"
              >
                <div className="vd-flip-face vd-flip-front">
                  <Page page={pages[front]} number={front + 1} />
                </div>
                <div className="vd-flip-face vd-flip-back">
                  <Page page={pages[front + 1]} number={front + 2} />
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
          disabled={position === 0}
        >
          <ChevronLeft aria-hidden size={20} />
        </button>
        <p aria-live="polite">{showing}</p>
        <button
          type="button"
          aria-label={t('magazineViewer.next')}
          onClick={() => go(1)}
          disabled={position === last}
        >
          <ChevronRight aria-hidden size={20} />
        </button>
      </div>
      {booklet ? (
        <figcaption className="vd-flip-caption">
          <a href="/booklet/vardenia-a4.pdf">{t('homeFinish.openIssue')}</a>
        </figcaption>
      ) : null}
    </figure>
  )
}
