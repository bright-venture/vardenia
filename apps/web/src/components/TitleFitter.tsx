'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

/**
 * Keeps page titles to two lines at most, in every language (designer,
 * 29 Nov 2026).
 *
 * A long title, or a short one in a language that runs longer than English,
 * used to wrap onto three or four lines. This steps the font size down, 5% at
 * a time, until the title fits on two lines, and never below 55% of its
 * designed size. It starts from the stylesheet's size every time, so a wider
 * window gets the full size back.
 *
 * Purely visual: it only sets an inline font-size on headings. Add
 * `data-fit="off"` to a heading to leave it alone.
 */
const SELECTOR = '#vd-content :is(h1, h2):not([data-fit="off"])'
const MAX_LINES = 2
const MIN_SCALE = 0.55

function lineCount(el: HTMLElement) {
  const style = getComputedStyle(el)
  const size = parseFloat(style.fontSize)
  const lh = style.lineHeight === 'normal' ? size * 1.2 : parseFloat(style.lineHeight)
  if (!lh) return 1
  return Math.round(el.getBoundingClientRect().height / lh)
}

function fit(el: HTMLElement) {
  el.style.fontSize = ''
  // Hidden or empty headings have no lines to count.
  if (!el.offsetParent || !el.textContent?.trim()) return
  if (lineCount(el) <= MAX_LINES) return
  const base = parseFloat(getComputedStyle(el).fontSize)
  for (let scale = 0.95; scale >= MIN_SCALE; scale -= 0.05) {
    el.style.fontSize = `${(base * scale).toFixed(1)}px`
    if (lineCount(el) <= MAX_LINES) return
  }
}

function fitAll() {
  document.querySelectorAll<HTMLElement>(SELECTOR).forEach(fit)
}

export function TitleFitter() {
  const pathname = usePathname()

  useEffect(() => {
    let frame = 0
    const run = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(fitAll)
    }
    run()
    // Again once the display fonts have loaded: the fallback font has
    // different widths.
    document.fonts?.ready.then(run).catch(() => {})

    let width = window.innerWidth
    const onResize = () => {
      if (window.innerWidth === width) return
      width = window.innerWidth
      run()
    }
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', onResize)
    }
  }, [pathname])

  return null
}
