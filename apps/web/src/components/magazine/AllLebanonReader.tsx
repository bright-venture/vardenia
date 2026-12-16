'use client'

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

/**
 * The whole All Lebanon edition, 200 pages, read in the browser (marketing
 * team, 3 Dec 2026: the issue page used to offer only the Beirut spread).
 *
 * The designers' page images are built into the site (public/magazine-pages),
 * so this needs no database and no PDF. Two pages side by side from `sm` up,
 * one below, like the printed magazine; the cover and the last page stand
 * alone. English only, like the rest of the All Lebanon page.
 */
const PAGES = 200
const WIDE = '(min-width: 640px)'
const subscribe = (notify: () => void) => {
  const list = window.matchMedia(WIDE)
  list.addEventListener('change', notify)
  return () => list.removeEventListener('change', notify)
}
const wideNow = () => window.matchMedia(WIDE).matches
const src = (page: number) => `/magazine-pages/all-lebanon/${String(page).padStart(3, '0')}.webp`

const button =
  'focus-visible:outline-gold-300 border-ink-100 bg-surface-raised text-ink-900 hover:border-ink-300 hover:bg-surface-sunken inline-flex min-h-11 min-w-11 items-center justify-center gap-1 border rounded-md px-3 text-sm transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-40'

/** The first page of the view that holds `page`: 1, then 2, 4, 6 ... in pairs. */
const viewStart = (page: number, wide: boolean) =>
  wide ? (page <= 1 ? 1 : page - (page % 2)) : page

export function AllLebanonReader() {
  const wide = useSyncExternalStore(subscribe, wideNow, () => true)
  const [page, setPage] = useState(1)
  const [jump, setJump] = useState('')

  const start = viewStart(page, wide)
  const visible = wide
    ? start === 1
      ? [1]
      : [start, start + 1].filter((n) => n <= PAGES)
    : [start]
  const step = wide ? (start === 1 ? 1 : 2) : 1
  const first = visible[0]!
  const last = visible[visible.length - 1]!
  const label = first === last ? `Page ${first}` : `Pages ${first}–${last}`

  const go = useCallback((n: number) => setPage(Math.min(PAGES, Math.max(1, Math.round(n)))), [])
  const previous = () => go(wide ? (start <= 2 ? 1 : start - 2) : start - 1)
  const next = () => go(start + step)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && /^(input|textarea|select)$/i.test(target.tagName)) return
      if (event.key === 'ArrowRight') go(start + step)
      if (event.key === 'ArrowLeft') go(wide ? (start <= 2 ? 1 : start - 2) : start - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, start, step, wide])

  return (
    <section
      id="all-lebanon-edition"
      aria-label="Read the All Lebanon edition"
      className="mx-auto mt-16 max-w-5xl scroll-mt-24"
    >
      <h2 className="font-display text-ink-900 text-3xl">Read the full edition</h2>
      <p className="text-ink-500 mt-2 text-sm">
        All 200 pages, as printed. Turn the pages with the arrows, or jump to a page.
      </p>

      <div
        className={`mt-6 grid gap-2 ${visible.length === 2 ? 'grid-cols-2' : 'mx-auto max-w-md grid-cols-1'}`}
        dir="ltr"
      >
        {visible.map((n) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={n}
            src={src(n)}
            alt={`All Lebanon, page ${n}`}
            width={925}
            height={1313}
            className="border-ink-100 h-auto w-full border"
            decoding="async"
          />
        ))}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3" dir="ltr">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={button}
            onClick={previous}
            disabled={start <= 1}
            aria-label="Previous pages"
          >
            <ChevronLeft aria-hidden className="size-4" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            className={button}
            onClick={next}
            disabled={last >= PAGES}
            aria-label="Next pages"
          >
            <ChevronRight aria-hidden className="size-4" strokeWidth={1.5} />
          </button>
          <span className="text-ink-900 px-2 text-sm tabular-nums" aria-live="polite">
            {label} of {PAGES}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={button} onClick={() => go(4)}>
            Go to Beirut
          </button>
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              const n = Number(jump)
              if (Number.isFinite(n) && n >= 1) go(n)
              setJump('')
            }}
          >
            <label htmlFor="all-lebanon-jump" className="text-ink-500 text-sm">
              Page
            </label>
            <input
              id="all-lebanon-jump"
              inputMode="numeric"
              pattern="[0-9]*"
              value={jump}
              onChange={(event) => setJump(event.target.value.replace(/\D/g, '').slice(0, 3))}
              className="border-ink-100 bg-surface-raised text-ink-900 min-h-11 w-20 rounded-md border px-3 text-base"
            />
            <button type="submit" className={button}>
              Go
            </button>
          </form>
        </div>
      </div>
    </section>
  )
}
