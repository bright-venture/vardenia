'use client'

import { useSyncExternalStore } from 'react'
import { usePathname } from '../i18n/routing'

const subscribe = (update: () => void) => {
  window.addEventListener('popstate', update)
  return () => window.removeEventListener('popstate', update)
}
const query = () => window.location.search
const empty = () => ''

// Listing pages stay static. Read the guest's dates and filters after hydration.
export function useBookingReturn(anchor: 'book' | 'rooms') {
  const path = usePathname()
  return path + useSyncExternalStore(subscribe, query, empty) + '#' + anchor
}
