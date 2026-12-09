import { LAYOUT_SHAPE } from '@vardenia/core/page-layouts'
import type { MagazinePage } from '@vardenia/core/magazine-view'
import { PAGE_RATIO } from '../places/preview-model'
import { EditorialPage } from './EditorialPage'
import { ListingCard } from './ListingCard'
import { PrintedListing, useArtwork } from './PrintedListing'
import { CARD_STYLE } from './card-budget'
import type { MagazineLabels } from './magazine-labels'
import { pageBox, placeIn, templateSlot } from './template-boxes'
import type { MagazineBusiness } from './types'

const [RATIO_W, RATIO_H] = PAGE_RATIO.split('/').map((n) => Number(n.trim())) as [number, number]

/**
 * One page (or, for a full spread, two pages wide) of the magazine. The root
 * is the layout container: type and spacing are in `cqw` through `--u`, so the
 * page scales as one piece, whatever width the viewer gives it.
 */
export function MagazinePageView({
  page,
  businesses,
  regionName,
  highlight,
  labels,
  dir,
  imageFor = null,
  draftPhotoLabel,
}: {
  page: MagazinePage
  businesses: Map<number, MagazineBusiness>
  regionName: string | null
  highlight: number | null
  labels: MagazineLabels
  dir: 'ltr' | 'rtl'
  /** The printed page images (a template with a built-in design), or null to draw the page. */
  draftPhotoLabel?: string
  imageFor?: ((page: number) => string | null) | null
}) {
  const span = page.kind === 'listings' ? page.span : 1
  const images = imageFor ? Array.from({ length: span }, (_, i) => imageFor(page.page + i)) : []
  if (images.length > 0 && images.every(Boolean)) {
    return (
      <PrintedPage
        page={page}
        span={span}
        draftPhotoLabel={draftPhotoLabel}
        images={images as string[]}
        businesses={businesses}
        highlight={highlight}
        labels={labels}
        dir={dir}
      />
    )
  }
  const grid = page.kind === 'listings' ? CARD_STYLE[page.layout] : undefined
  const slotCount = page.kind === 'listings' ? LAYOUT_SHAPE[page.layout].slots : 0
  return (
    <div
      dir={dir}
      data-page={page.page}
      data-span={span}
      style={
        {
          aspectRatio: `${RATIO_W * span} / ${RATIO_H}`,
          containerType: 'inline-size',
          '--u': `${1 / span}cqw`,
        } as React.CSSProperties
      }
      className="bg-surface-base text-ink-900 border-ink-100 font-body relative flex w-full flex-col overflow-hidden border shadow-lg"
    >
      {page.kind === 'editorial' || !grid ? (
        <EditorialPage
          page={page.page}
          note={page.kind === 'editorial' ? page.note : null}
          labels={labels}
        />
      ) : (
        <>
          <div
            className="bg-ink-100 grid min-h-0 flex-1 gap-px"
            style={{
              gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))`,
            }}
          >
            {page.slots.slice(0, slotCount).map((slot) => (
              <ListingCard
                key={slot.number}
                number={slot.number}
                layout={page.layout}
                business={businesses.get(slot.number)}
                draftPhotoLabel={highlight === slot.number ? draftPhotoLabel : undefined}
                highlighted={highlight === slot.number}
                labels={labels}
              />
            ))}
          </div>
          <footer
            dir="ltr"
            data-footer
            className="text-ink-500 flex shrink-0 justify-center tracking-widest"
            style={{ fontSize: 'calc(var(--u) * 2)', padding: 'calc(var(--u) * 1.2)' }}
          >
            {['VARDENIA.COM', String(page.page), regionName ? regionName.toUpperCase() : null]
              .filter(Boolean)
              .join(' | ')}
          </footer>
        </>
      )}
    </div>
  )
}

/**
 * The designer's printed page as it will be printed, with each slot a business
 * has reserved drawn into the design (PrintedListing: its photo in the
 * design's photo box, its words where the placeholder words were) and the
 * reader's own slot ringed with "You". Free slots show the page as it is.
 * Each slot sits on its frame in the design (template-boxes), the same on all
 * the built-in designs.
 */
function PrintedPage({
  page,
  span,
  images,
  businesses,
  draftPhotoLabel,
  highlight,
  labels,
  dir,
}: {
  page: MagazinePage
  span: 1 | 2
  images: string[]
  businesses: Map<number, MagazineBusiness>
  draftPhotoLabel?: string
  highlight: number | null
  labels: MagazineLabels
  dir: 'ltr' | 'rtl'
}) {
  const slots =
    page.kind === 'listings'
      ? page.slots
          .slice(0, LAYOUT_SHAPE[page.layout].slots)
          .map((slot, index) => ({ slot, boxes: templateSlot(page.layout, index) }))
      : []
  const artwork = useArtwork(
    images[0],
    slots.some(({ slot }) => businesses.has(slot.number)),
  )
  return (
    <div
      dir={dir}
      data-page={page.page}
      data-span={span}
      data-printed
      style={
        {
          aspectRatio: `${RATIO_W * span} / ${RATIO_H}`,
          containerType: 'inline-size',
          '--u': `${1 / span}cqw`,
        } as React.CSSProperties
      }
      className="bg-surface-base border-ink-100 relative flex w-full overflow-hidden border shadow-lg"
    >
      {images.map((src, i) => (
        // Plain img: static files of a fixed size, already compressed; the
        // image optimiser would only re-encode them.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          src={src}
          alt={labels.page(page.page + i)}
          loading={draftPhotoLabel ? 'eager' : 'lazy'}
          decoding="async"
          className="h-full min-w-0 flex-1 object-cover"
        />
      ))}
      {slots.map(({ slot, boxes }) => {
        if (!boxes) return null
        const business = businesses.get(slot.number)
        const mine = highlight === slot.number
        return (
          <div
            key={slot.number}
            data-slot={slot.number}
            {...(mine ? { 'data-you': '' } : {})}
            // The design is drawn left to right whatever the reader's language.
            dir="ltr"
            style={placeIn(boxes.card, pageBox(span))}
            className={`pointer-events-none ${mine ? 'outline-gold-500 z-10 outline outline-[3px] -outline-offset-[3px]' : ''}`}
          >
            {business ? (
              <PrintedListing
                business={business}
                slot={boxes}
                artwork={artwork}
                labels={labels}
                draftPhotoLabel={mine ? draftPhotoLabel : undefined}
              />
            ) : null}
            {mine ? (
              <span
                dir={dir}
                className={`absolute top-0 font-semibold ${dir === 'rtl' ? 'left-0' : 'right-0'} ${
                  business ? 'bg-gold-500 text-ink-900' : 'bg-ink-900/85 text-surface-base shadow'
                }`}
                style={{
                  fontSize: 'calc(var(--u) * 2.2)',
                  padding: 'calc(var(--u) * 0.5) calc(var(--u) * 1.4)',
                }}
              >
                {labels.you}
              </span>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
