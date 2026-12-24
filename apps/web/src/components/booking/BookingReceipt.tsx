'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { NOTICE_SUCCESS } from '../formStyles'

/**
 * The box a guest sees once a booking is sent, with its reference.
 *
 * It replaces a form several screens tall, so the page shrinks and the reader,
 * who was at the button at the bottom, was left looking at whatever comes next
 * (the map) with the reference out of sight above (24 December 2026). It now
 * brings itself to the top of the window, clear of the sticky header, and takes
 * focus, so a screen reader reads it as well.
 */
export function BookingReceipt({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.focus({ preventScroll: true })
    box.current?.scrollIntoView?.({ block: 'start' })
  }, [])
  return (
    <div
      ref={box}
      tabIndex={-1}
      role="status"
      className={`${NOTICE_SUCCESS} focus-visible:outline-gold-300 scroll-mt-52 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${className}`}
    >
      {children}
    </div>
  )
}
