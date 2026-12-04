/* eslint-disable @next/next/no-img-element -- a same-origin media path, sized by the page */
import { useEffect, useState } from 'react'
import {
  DESCRIPTION_MAX,
  NAME_MAX,
  PAGE_HEIGHT,
  clampStyle,
  clampText,
} from '../places/preview-model'
import type { MagazineLabels } from './magazine-labels'
import { placeIn, type Box, type TemplateSlot } from './template-boxes'
import type { MagazineBusiness } from './types'

/**
 * A business drawn INTO its slot of the designer's printed page (4 December
 * 2026; it used to be a card of the site's own over the whole slot, with the
 * photo on its own side and no QR box). The design stays as drawn: its frame,
 * its QR box and "Call to action". The business takes the design's places
 * (template-boxes): its photo fills the design's photo box, and its category,
 * name and description are set where the placeholder words were, in the
 * design's type (a plain bold sans, navy names, the category in the colour
 * the design gives that slot), over a patch of the page's own paper that
 * hides the placeholder words.
 *
 * With no photo yet, the design's empty photo box shows (in the form, with
 * "Main photo" on it). Sizes are in `u` (one page width / 100).
 */

const u = (n: number) => `calc(var(--u) * ${n})`

/**
 * The design's type, measured from the pages (a page is 925 px wide, so 1u is
 * 9.25 px): category capitals 16 px, the name 36 px bold, the description
 * 18 px on 20 px lines. The offsets put each line's capitals where the
 * design's are: the name's 3u under the category's, the description's 8u
 * under the name's.
 */
const TYPE = {
  family: "'Helvetica Neue', Helvetica, Arial, sans-serif",
  category: 2.42,
  name: 3.85,
  nameLeading: 1.05,
  body: 2,
  bodyLeading: 2.3,
  /** From the top of the category's capitals up to the top of its line. */
  categoryLeading: 1.25,
  capTop: 0.618,
  afterCategory: 0.02,
  /**
   * Room above the first line inside the text box, which clips at its edges:
   * letters are never cut at the top, whatever the font's own spacing.
   */
  headroom: 0.8,
  beforeDescription: 4.24,
  /** Where the description's first line starts, under a one-line name. */
  descriptionTop: 11.33,
}
const NAVY = 'rgb(12, 22, 52)'
const BODY_INK = 'rgb(40, 40, 44)'
/** The design's paper and category colour, until the page image has been read. */
const PAPER = 'rgb(240, 239, 235)'

/** How many description lines fit in the slot's text box under a one-line name. */
export function descriptionLines(text: Box): number {
  const room = (text.y1 - text.y0) * PAGE_HEIGHT - TYPE.descriptionTop
  return Math.max(1, Math.floor(room / TYPE.bodyLeading))
}

export function PrintedListing({
  business,
  slot,
  artwork,
  labels,
  draftPhotoLabel,
}: {
  business: MagazineBusiness
  slot: TemplateSlot
  artwork: Artwork
  labels: MagazineLabels
  /** In the form, on the owner's own slot: "Main photo" on the empty photo box. */
  draftPhotoLabel?: string
}) {
  const { card, photo, text } = slot
  const description = clampText(business.description, DESCRIPTION_MAX)
  const paper = (b: Box) => artwork.paperIn(b) ?? PAPER
  // The text starts at the design's place and may run down to the box's end.
  const { height: maxHeight, ...placed } = placeIn(text, card)
  const textBox = { ...placed, maxHeight: `calc(${maxHeight} + ${u(TYPE.headroom)})` }
  return (
    <div
      data-listing={business.number}
      className="absolute inset-0"
      // Hidden for the moment the page image is read, so the placeholder
      // words never show through a patch of the wrong colour.
      style={{ opacity: artwork.state === 'loading' ? 0 : 1 }}
    >
      {slot.covers.map((cover, i) => (
        <div
          key={i}
          aria-hidden
          style={{ ...placeIn(cover, card), backgroundColor: paper(cover) }}
        />
      ))}
      <div style={placeIn(photo, card)} className="overflow-hidden" data-photo-box>
        {business.photoUrl ? (
          <img
            src={business.photoUrl}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
            data-photo
          />
        ) : draftPhotoLabel ? (
          <span
            data-photo-placeholder
            className="absolute inset-x-0 bottom-[12%] text-center"
            style={{ fontFamily: TYPE.family, fontSize: u(2.2), color: BODY_INK }}
          >
            {draftPhotoLabel}
          </span>
        ) : (
          <span data-photo-placeholder hidden />
        )}
      </div>
      <div
        dir="auto"
        className="flex flex-col overflow-hidden"
        style={{
          ...textBox,
          marginTop: u(-(TYPE.capTop + TYPE.headroom)),
          paddingTop: u(TYPE.headroom),
          fontFamily: TYPE.family,
        }}
      >
        {business.category ? (
          <p
            className="uppercase"
            style={{
              fontFamily: TYPE.family,
              fontSize: u(TYPE.category),
              lineHeight: TYPE.categoryLeading,
              letterSpacing: '0.02em',
              marginBottom: u(TYPE.afterCategory),
              color: artwork.inkIn(slot.category) ?? NAVY,
            }}
          >
            {labels.category(business.category)}
          </p>
        ) : (
          <p
            aria-hidden
            style={{ height: u(TYPE.category * TYPE.categoryLeading + TYPE.afterCategory) }}
          />
        )}
        <h3
          className="[overflow-wrap:anywhere]"
          style={{
            // The site styles headings in its display serif: the design's own sans, set here.
            fontFamily: TYPE.family,
            fontWeight: 700,
            letterSpacing: 'normal',
            fontSize: u(TYPE.name),
            lineHeight: TYPE.nameLeading,
            color: NAVY,
            ...clampStyle(2),
          }}
        >
          {clampText(business.name, NAME_MAX)}
        </h3>
        {description ? (
          <p
            className="[overflow-wrap:anywhere]"
            style={{
              fontFamily: TYPE.family,
              fontSize: u(TYPE.body),
              lineHeight: u(TYPE.bodyLeading),
              marginTop: u(TYPE.beforeDescription),
              color: BODY_INK,
              ...clampStyle(descriptionLines(text)),
            }}
            data-description
          >
            {description}
          </p>
        ) : null}
      </div>
    </div>
  )
}

/** What a printed page's image tells the listings drawn on it. */
export interface Artwork {
  /** 'loading' until the image is read; 'unavailable' where it cannot be (no canvas, an error). */
  state: 'loading' | 'ready' | 'unavailable'
  /** The paper colour inside a box of the page (the commonest colour there), or null. */
  paperIn: (box: Box) => string | null
  /** The colour of the ink inside a box (what differs most from its paper), or null. */
  inkIn: (box: Box) => string | null
}

const NOTHING = () => null

/**
 * Reads a printed page's image once, so the listings on it can match its
 * paper and its category colours. Only when the page has a listing to draw
 * (`wanted`): a page of free slots shows the design alone and reads nothing.
 */
export function useArtwork(src: string | undefined, wanted: boolean): Artwork {
  const [read, setRead] = useState<{ src: string; pixels: Pixels | null } | null>(null)
  useEffect(() => {
    if (!src || !wanted || typeof document === 'undefined') return
    let live = true
    const img = new Image()
    img.onload = () => {
      if (live) setRead({ src, pixels: pixelsOf(img) })
    }
    img.onerror = () => {
      if (live) setRead({ src, pixels: null })
    }
    img.src = src
    return () => {
      live = false
    }
  }, [src, wanted])
  const pixels = read && read.src === src ? read.pixels : undefined
  if (pixels === undefined) return { state: 'loading', paperIn: NOTHING, inkIn: NOTHING }
  if (pixels === null) return { state: 'unavailable', paperIn: NOTHING, inkIn: NOTHING }
  return {
    state: 'ready',
    paperIn: (b) => paperOf(pixels, b),
    inkIn: (b) => inkOf(pixels, b),
  }
}

interface Pixels {
  data: Uint8ClampedArray
  width: number
  height: number
}

function pixelsOf(img: HTMLImageElement): Pixels | null {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx || !canvas.width || !canvas.height) return null
    ctx.drawImage(img, 0, 0)
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    return { data, width: canvas.width, height: canvas.height }
  } catch {
    return null
  }
}

/** Each pixel of a box (on the first page of a spread: the image is one page). */
function* pixelsIn(p: Pixels, b: Box) {
  const x0 = Math.max(0, Math.floor(b.x0 * p.width))
  const x1 = Math.min(p.width, Math.ceil(b.x1 * p.width))
  const y0 = Math.max(0, Math.floor(b.y0 * p.height))
  const y1 = Math.min(p.height, Math.ceil(b.y1 * p.height))
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * p.width + x) * 4
      yield [p.data[i]!, p.data[i + 1]!, p.data[i + 2]!] as const
    }
  }
}

function paperRgb(p: Pixels, b: Box): [number, number, number] | null {
  const counts = new Map<number, number>()
  let best = -1
  let most = 0
  for (const [r, g, bl] of pixelsIn(p, b)) {
    const key = (r << 16) | (g << 8) | bl
    const n = (counts.get(key) ?? 0) + 1
    counts.set(key, n)
    if (n > most) [best, most] = [key, n]
  }
  return best < 0 ? null : [(best >> 16) & 255, (best >> 8) & 255, best & 255]
}

function paperOf(p: Pixels, b: Box): string | null {
  const rgb = paperRgb(p, b)
  return rgb ? `rgb(${rgb.join(', ')})` : null
}

function inkOf(p: Pixels, b: Box): string | null {
  const paper = paperRgb(p, b)
  if (!paper) return null
  let [r, g, bl, n] = [0, 0, 0, 0]
  for (const px of pixelsIn(p, b)) {
    const far = Math.abs(px[0] - paper[0]) + Math.abs(px[1] - paper[1]) + Math.abs(px[2] - paper[2])
    // The letters' cores, not their soft edges.
    if (far < 160) continue
    r += px[0]
    g += px[1]
    bl += px[2]
    n++
  }
  return n ? `rgb(${[r, g, bl].map((v) => Math.round(v / n)).join(', ')})` : null
}
