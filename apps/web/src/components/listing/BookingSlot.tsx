'use client'

import type { ReactNode } from 'react'
import { useSyncExternalStore } from 'react'

/**
 * Where a listing's booking form sits (designer, 1 Dec 2026): beside the
 * photographs on a wide screen, as before, and at the very end of the page,
 * after all the information, on a phone or tablet (the phone's booking bar
 * links down to it).
 *
 * The page puts the same form in both places and this keeps exactly one of
 * them mounted, so the form's field ids are never on the page twice. The
 * server renders the phone order; a wide screen moves it up on hydration.
 */
const QUERY = '(min-width: 1024px)'

function subscribe(notify: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {}
  const media = window.matchMedia(QUERY)
  media.addEventListener('change', notify)
  return () => media.removeEventListener('change', notify)
}
const read = () => window.matchMedia?.(QUERY).matches ?? false

export function BookingSlot({ at, children }: { at: 'top' | 'end'; children: ReactNode }) {
  const wide = useSyncExternalStore(subscribe, read, () => false)
  return (at === 'top') === wide ? <>{children}</> : null
}
