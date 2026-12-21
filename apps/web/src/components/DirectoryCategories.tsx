'use client'

import { useEffect, useRef, type ReactNode } from 'react'

/** Keep the links and native scrolling intact, including keyboard and RTL scrolling. */
export function DirectoryCategories({ label, children }: { label: string; children: ReactNode }) {
  const rail = useRef<HTMLElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const row = rail.current
    const bar = track.current
    const indicator = thumb.current
    if (!row || !bar || !indicator) return
    const sign = getComputedStyle(row).direction === 'rtl' ? -1 : 1
    const update = () => {
      const width = row.clientWidth
      const overflow = row.scrollWidth - width
      bar.hidden = overflow <= 1
      if (bar.hidden) return
      const fraction = width / row.scrollWidth
      // Negative scrollLeft in RTL. Clamp elastic overscroll at both ends on iOS.
      const offset = sign * Math.max(0, Math.min(sign * row.scrollLeft, overflow))
      indicator.style.width = `${fraction * 100}%`
      indicator.style.transform = `translateX(${offset * fraction}px)`
    }
    const resize = new ResizeObserver(update)
    resize.observe(row)
    for (const link of row.children) resize.observe(link)
    row.addEventListener('scroll', update, { passive: true })
    update()
    return () => {
      resize.disconnect()
      row.removeEventListener('scroll', update)
    }
  }, [children])

  return (
    <div className="relative min-w-0">
      <nav
        ref={rail}
        className="vd-directory-categories border-ink-100 scrollbar-none mt-10 flex gap-2 overflow-x-auto border-y py-4"
        aria-label={label}
        onFocus={(event) => {
          if (event.target.matches('a:focus-visible')) {
            event.target.scrollIntoView({
              block: 'nearest',
              inline: 'nearest',
              behavior: 'instant',
            })
          }
        }}
      >
        {children}
      </nav>
      <div
        ref={track}
        hidden
        aria-hidden="true"
        className="bg-ink-100 pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden"
      >
        <div ref={thumb} className="bg-gold-700 h-full" />
      </div>
    </div>
  )
}
