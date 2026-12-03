'use client'

import { useEffect, useId, useRef, type ReactNode } from 'react'
import { usePathname } from '../../i18n/routing'

/** How long the pointer may be outside the menu before a hover-opened menu closes. */
export const HOVER_CLOSE_DELAY_MS = 300

/** Native disclosure works without scripts; hover is an optional enhancement. */
export function DropdownNav({
  label,
  children,
  align = 'start',
  wide = false,
  preserveInitialOpen = false,
  className = '',
}: {
  label: string
  children: ReactNode
  align?: 'start' | 'end'
  wide?: boolean
  preserveInitialOpen?: boolean
  /** Extra classes on the disclosure, e.g. to hide one menu at some widths. */
  className?: string
}) {
  const root = useRef<HTMLDetailsElement>(null)
  // Opened on purpose (click, tap or keyboard): stays open when the pointer
  // leaves, until an outside click, Escape, a link, focus leaving or another
  // menu closes it. A menu opened by hover alone is not pinned.
  const pinned = useRef(false)
  // Hover-out waits a moment before closing: the wide panel sits below the
  // header, so the pointer crosses a strip that is outside the disclosure on
  // its way from the trigger to the panel.
  const closeTimer = useRef<number | undefined>(undefined)
  const cancelClose = () => window.clearTimeout(closeTimer.current)
  const panelId = useId()
  const pathname = usePathname()
  const previousPath = useRef(pathname)

  // Closed on navigation; a menu opened before the page was interactive stays
  // open on first load (designer update, 19 November 2026).
  useEffect(() => {
    if (root.current && (!preserveInitialOpen || previousPath.current !== pathname)) {
      root.current.open = false
    }
    previousPath.current = pathname
  }, [pathname, preserveInitialOpen])

  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) root.current.open = false
    }
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.clearTimeout(closeTimer.current)
    }
  }, [])

  const closePeers = () => {
    document
      .querySelectorAll<HTMLDetailsElement>('details[data-vd-desktop-dropdown][open]')
      .forEach((peer) => {
        if (peer === root.current) return
        const summary = peer.querySelector('summary')
        if (peer.contains(document.activeElement) && document.activeElement !== summary) {
          summary?.focus({ preventScroll: true })
        }
        peer.open = false
      })
  }

  return (
    <details
      ref={root}
      name="vd-desktop-navigation"
      // A visitor can natively open the disclosure before React attaches.
      suppressHydrationWarning={preserveInitialOpen}
      data-vd-desktop-dropdown
      className={`${wide ? 'vd-discovery-dropdown group' : 'group relative'} ${className}`.trim()}
      onToggle={(event) => {
        // Every way of closing (outside click, Escape, a link, focus leaving,
        // navigation, another menu) ends the pin.
        if (!event.currentTarget.open) {
          pinned.current = false
          cancelClose()
        }
      }}
      onPointerEnter={(event) => {
        cancelClose()
        if (event.pointerType === 'mouse' && root.current && !root.current.open) {
          closePeers()
          root.current.open = true
        }
      }}
      onPointerLeave={() => {
        if (!root.current?.open || pinned.current) return
        cancelClose()
        closeTimer.current = window.setTimeout(() => {
          if (root.current && !pinned.current && !root.current.contains(document.activeElement))
            root.current.open = false
        }, HOVER_CLOSE_DELAY_MS)
      }}
      onBlur={(event) => {
        // Closes only when focus moves to something outside (a keyboard user
        // tabbing away). Safari does not focus a link on a tap or click, so
        // focus leaves for nowhere (relatedTarget null) while the link is being
        // pressed: closing then hid the link before its click, and on iPad no
        // menu link opened (3 December 2026). A tap outside is closed by the
        // pointerdown listener above.
        const next = event.relatedTarget as Node | null
        if (next && !event.currentTarget.contains(next)) {
          event.currentTarget.open = false
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && event.currentTarget.open) {
          event.preventDefault()
          event.stopPropagation()
          event.currentTarget.open = false
          event.currentTarget.querySelector('summary')?.focus({ preventScroll: true })
        }
      }}
      onClick={(event) => {
        if ((event.target as Element).closest('a') && root.current) root.current.open = false
      }}
    >
      <summary
        onClick={(event) => {
          cancelClose()
          if (!root.current?.open) {
            closePeers()
            pinned.current = true
          } else if (!pinned.current) {
            // Hover opened it a moment ago: the click means "keep it open",
            // not "close it". A second click closes it.
            event.preventDefault()
            pinned.current = true
          }
        }}
        aria-controls={panelId}
        className="text-ink-700 hover:text-ink-900 group-open:text-ink-900 flex h-full cursor-pointer list-none items-center gap-1 px-2 py-1.5 text-sm transition-colors [&::-webkit-details-marker]:hidden"
      >
        {label}
        <svg
          aria-hidden
          viewBox="0 0 12 12"
          className="h-3 w-3 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3 4.5 6 7.5 9 4.5" />
        </svg>
      </summary>

      {/* Padding bridges trigger and panel, so pointer travel has no dead gap. */}
      <div
        id={panelId}
        className={`absolute top-full z-50 pt-3 ${align === 'end' ? 'end-0' : 'start-0'}`}
      >
        <div className={wide ? 'vd-discovery-panel' : 'vd-editorial-panel'}>{children}</div>
      </div>
    </details>
  )
}
