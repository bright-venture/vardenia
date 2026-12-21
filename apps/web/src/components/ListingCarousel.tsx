'use client'
import { motionAllowed } from './motion-preference'

import Image from 'next/image'
import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

/**
 * The photographs at the top of a bookable listing (designer, 29 Nov 2026):
 * the hero first, then the gallery, one at a time. A native scroll-snap strip,
 * so a phone swipes it with no script; the arrows and dots are the desktop way
 * through and keep the strip's position in step.
 */
export function ListingCarousel({
  images,
  prevLabel,
  nextLabel,
}: {
  images: { src: string; alt: string }[]
  prevLabel: string
  nextLabel: string
}) {
  const strip = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const count = images.length

  const go = (to: number) => {
    const el = strip.current
    if (!el) return
    const next = (to + count) % count
    // scrollLeft is negative in RTL; offsetLeft of the slide is the safe target.
    const slide = el.children[next] as HTMLElement | undefined
    if (slide)
      el.scrollTo({
        left: slide.offsetLeft - el.offsetLeft,
        behavior: motionAllowed() ? 'smooth' : 'instant',
      })
    setIndex(next)
  }

  const onScroll = () => {
    const el = strip.current
    if (!el || el.clientWidth === 0) return
    const at = Math.round(Math.abs(el.scrollLeft) / el.clientWidth)
    if (at !== index) setIndex(Math.min(at, count - 1))
  }

  return (
    <div className="vd-listing-carousel">
      <div
        ref={strip}
        onScroll={onScroll}
        className="vd-listing-carousel-strip"
        aria-roledescription="carousel"
      >
        {images.map((image, i) => (
          <div
            key={image.src}
            className="vd-listing-carousel-slide"
            aria-roledescription="slide"
            aria-label={`${i + 1} / ${count}`}
            aria-hidden={i !== index}
          >
            <Image
              data-vd-photo
              src={image.src}
              alt={image.alt}
              fill
              priority={i === 0}
              sizes="(max-width: 1024px) 100vw, 55vw"
              className="object-cover"
            />
          </div>
        ))}
      </div>

      {count > 1 ? (
        <>
          <button
            type="button"
            className="vd-listing-carousel-arrow"
            data-side="start"
            aria-label={prevLabel}
            onClick={() => go(index - 1)}
          >
            <ChevronLeft size={20} aria-hidden className="rtl:-scale-x-100" />
          </button>
          <button
            type="button"
            className="vd-listing-carousel-arrow"
            data-side="end"
            aria-label={nextLabel}
            onClick={() => go(index + 1)}
          >
            <ChevronRight size={20} aria-hidden className="rtl:-scale-x-100" />
          </button>
          {/* "1 / 17" in the corner, as on the travel apps (1 Dec 2026). */}
          <span
            className="vd-listing-carousel-count bg-ink-900/70 text-surface-base absolute bottom-3 end-3 rounded-md px-2.5 py-1 font-mono text-xs tabular-nums"
            aria-hidden
          >
            {index + 1} / {count}
          </span>
          <div className="vd-listing-carousel-dots" aria-hidden>
            {images.map((image, i) => (
              <span key={image.src} data-on={i === index || undefined} />
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}
