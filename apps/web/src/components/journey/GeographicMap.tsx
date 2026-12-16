'use client'
import { useEffect, useId, useRef, useState } from 'react'
import { lebanonPath } from './map-path'
import { MAP_SIZE, RELIEF_FRAME } from './map-projection'

/**
 * Lebanon's outline, with the relief photograph clipped inside it.
 *
 * The relief is an SVG <image>, which browsers fetch as soon as it is in the
 * document - there is no `loading="lazy"` for it. Rendered three times on the
 * home page, all below the first screen, it was downloaded alongside the hero
 * photograph and slowed the first view. So the outline is drawn at once and
 * the relief is added when the map comes within a screen of the viewport,
 * which is what lazy loading does for an <img>.
 *
 * On a phone it is the 800 px copy (16 December 2026, Lighthouse): the full
 * 1581 px relief weighed 282 KiB for a map about 350 px wide. An SVG <image>
 * has no srcset, so the size is picked when the relief is added.
 */
const RELIEF_FULL = '/journey/lebanon-relief.webp'
const RELIEF_PHONE = '/journey/lebanon-relief-m.webp'
const PHONE = '(max-width: 700px)'

export function GeographicMap({ className = '' }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  const frame = useRef<SVGSVGElement>(null)
  const [relief, setRelief] = useState<string | null>(null)
  const near = relief !== null

  useEffect(() => {
    const el = frame.current
    if (!el || near) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRelief(window.matchMedia(PHONE).matches ? RELIEF_PHONE : RELIEF_FULL)
          observer.disconnect()
        }
      },
      { rootMargin: '100% 0px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [near])

  return (
    <svg
      ref={frame}
      className={className}
      viewBox={`0 0 ${MAP_SIZE} ${MAP_SIZE}`}
      aria-hidden
      focusable="false"
    >
      <defs>
        <clipPath id={id}>
          <path d={lebanonPath} />
        </clipPath>
      </defs>
      {relief && (
        <image
          href={relief}
          {...RELIEF_FRAME}
          preserveAspectRatio="none"
          clipPath={`url(#${id})`}
          className="vd-map-relief"
        />
      )}
      <path d={lebanonPath} className="vd-map-outline" />
    </svg>
  )
}
