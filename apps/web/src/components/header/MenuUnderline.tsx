'use client'

import { useEffect, useRef } from 'react'

/** Follows the native disclosures, including keyboard and pre-hydration opens. */
export function MenuUnderline() {
  const line = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const indicator = line.current
    const nav = indicator?.parentElement
    if (!indicator || !nav) return

    function measure() {
      if (!indicator || !nav) return
      const trigger = nav.querySelector<HTMLElement>(':scope > details[open] > summary')
      const parent = indicator.offsetParent
      if (!trigger || !parent || !trigger.offsetWidth) {
        indicator.removeAttribute('data-visible')
        return
      }
      const bounds = trigger.getBoundingClientRect()
      const origin = parent.getBoundingClientRect()
      const style = getComputedStyle(trigger)
      const start = parseFloat(style.paddingLeft)
      const end = parseFloat(style.paddingRight)
      indicator.style.width = `${bounds.width - start - end}px`
      indicator.style.transform = `translate(${bounds.left - origin.left + start}px, ${bounds.bottom - origin.top - 3}px)`
      indicator.setAttribute('data-visible', '')
    }

    const observer = new ResizeObserver(measure)
    observer.observe(nav)
    nav.querySelectorAll('summary').forEach((summary) => observer.observe(summary))
    nav.addEventListener('toggle', measure, true)
    window.addEventListener('resize', measure)
    measure()
    return () => {
      observer.disconnect()
      nav.removeEventListener('toggle', measure, true)
      window.removeEventListener('resize', measure)
    }
  }, [])

  return <span ref={line} aria-hidden className="vd-menu-underline" />
}
