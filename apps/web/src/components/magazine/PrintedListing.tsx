/* eslint-disable @next/next/no-img-element -- a same-origin media path, sized by the page */
import { useEffect, useState } from 'react'
import type { PageLayout } from '@vardenia/core/page-layouts'
import { DESCRIPTION_MAX, NAME_MAX, clampStyle, clampText } from '../places/preview-model'
import type { MagazineLabels } from './magazine-labels'
import type { MagazineBusiness } from './types'

/**
 * A business drawn into its slot on the designer's printed page (29 November
 * 2026), in the design's own style: the page's paper colour, the photo, the
 * category, the name in navy and the description, so a reserved slot reads
 * as the printed listing instead of a placeholder with a label over it.
 *
 * The card covers the whole slot (to the page edges), which hides the
 * placeholder whatever the page's design puts there. Sizes are in `u` (one
 * page width / 100), like the rest of the page.
 */

const u = (n: number) => `calc(var(--u) * ${n})`

/** The design's colours (read from the All Lebanon pages). */
const NAVY = '#0d1a38'
const CATEGORY = '#a5847b'

type Arrangement = 'photo-top' | 'photo-beside' | 'spread'

const STYLE: Record<
  PageLayout,
  { arrange: Arrangement; name: number; body: number; lines: number; photo: number }
> = {
  'full-spread': { arrange: 'spread', name: 4.6, body: 2.4, lines: 12, photo: 72 },
  'full-page': { arrange: 'photo-top', name: 4.6, body: 2.5, lines: 6, photo: 58 },
  'half-page': { arrange: 'photo-beside', name: 3.8, body: 2.2, lines: 8, photo: 46 },
  'three-third': { arrange: 'photo-beside', name: 3.2, body: 2, lines: 4, photo: 40 },
  'quarter-page': { arrange: 'photo-top', name: 3.2, body: 2, lines: 3, photo: 50 },
}

export function PrintedListing({
  business,
  layout,
  index,
  paper,
  labels,
}: {
  business: MagazineBusiness
  layout: PageLayout
  /** The slot's place on the page: half page and 1/3 alternate the photo's side, as the design does. */
  index: number
  /** The page's paper colour, or null for the site's. */
  paper: string | null
  labels: MagazineLabels
}) {
  const s = STYLE[layout]
  const description = clampText(business.description, DESCRIPTION_MAX)
  const contact = [business.address, business.phone].filter(Boolean)
  const photo = (
    <div className="bg-ink-100 min-h-0 min-w-0 overflow-hidden" style={photoBox(s)}>
      {business.photoUrl ? (
        <img
          src={business.photoUrl}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
          data-photo
        />
      ) : (
        <div data-photo-placeholder className="h-full w-full" aria-hidden />
      )}
    </div>
  )
  const text = (
    <div
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      style={{ gap: u(1), fontSize: u(s.body), color: NAVY }}
    >
      {business.category ? (
        <p className="uppercase" style={{ fontSize: u(s.body * 0.85), color: CATEGORY }}>
          {labels.category(business.category)}
        </p>
      ) : null}
      {/* The design sets names in a bold sans, not the site's display serif. */}
      <h3
        className="font-body font-bold leading-tight"
        style={{ fontSize: u(s.name), ...clampStyle(2) }}
      >
        {clampText(business.name, NAME_MAX)}
      </h3>
      {description ? (
        <p className="opacity-80" style={clampStyle(s.lines)} data-description>
          {description}
        </p>
      ) : null}
      {contact.length > 0 ? (
        <p className="mt-auto opacity-70" style={{ fontSize: u(s.body * 0.9), ...clampStyle(2) }}>
          {contact.map((part, i) => (
            <span key={i}>
              {i > 0 ? ' · ' : ''}
              {part === business.phone ? <bdi dir="ltr">{part}</bdi> : part}
            </span>
          ))}
        </p>
      ) : null}
    </div>
  )
  // Half page and 1/3: the first slot has its photo at the end, the next at
  // the start, and so on (the design's zigzag).
  const photoFirst = s.arrange === 'photo-top' || (s.arrange === 'photo-beside' && index % 2 === 1)
  const row = s.arrange !== 'photo-top'
  return (
    <article
      data-listing={business.number}
      className={`bg-surface-base flex h-full w-full ${row ? 'flex-row' : 'flex-col'}`}
      style={{
        ...(paper ? { backgroundColor: paper } : {}),
        gap: u(3),
        padding: s.arrange === 'spread' ? `${u(8)} ${u(6)}` : `${u(5)} ${u(6)}`,
      }}
    >
      {photoFirst ? photo : null}
      {text}
      {photoFirst ? null : photo}
    </article>
  )
}

function photoBox(s: (typeof STYLE)[PageLayout]): React.CSSProperties {
  if (s.arrange === 'photo-top') return { height: `${s.photo}%`, flexShrink: 0 }
  return { width: `${s.photo}%`, flexShrink: 0, alignSelf: 'stretch' }
}

/**
 * The paper colour of a printed page, read from its image: the commonest
 * colour that is not the grey of an empty photo box. Null until the image is
 * read, when the page is all photo, or where canvas is unavailable (tests).
 */
export function usePaperColour(src: string | undefined): string | null {
  const [read, setRead] = useState<{ src: string; colour: string | null } | null>(null)
  useEffect(() => {
    if (!src || typeof document === 'undefined') return
    let live = true
    const img = new Image()
    img.onload = () => {
      if (live) setRead({ src, colour: paperOf(img) })
    }
    img.src = src
    return () => {
      live = false
    }
  }, [src])
  return read && read.src === src ? read.colour : null
}

function paperOf(img: HTMLImageElement): string | null {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 30
    canvas.height = 42
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const counts = new Map<string, number>()
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!]
      // Paper is light; the empty photo boxes are a flat grey (222).
      if (r + g + b < 3 * 200) continue
      if (Math.abs(r - g) < 4 && Math.abs(g - b) < 4 && r < 232) continue
      const key = `${r},${g},${b}`
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    let best: string | null = null
    let most = 0
    for (const [key, n] of counts) {
      if (n > most) [best, most] = [key, n]
    }
    return best ? `rgb(${best})` : null
  } catch {
    return null
  }
}
