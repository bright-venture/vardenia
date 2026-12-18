'use client'
import { useSyncExternalStore } from 'react'
import { ROUTE_PLACES } from './destinations'
const routeKey = 'vardenia-discovery-route',
  routeEvent = 'vardenia:discovery-route'
const emptyRoute: string[] = []
let cachedRoute: string[] = emptyRoute,
  cachedRaw: string | null = null
export function parseDiscoveryRoute(raw: string | null): string[] {
  try {
    const value: unknown = JSON.parse(raw ?? '[]')
    return Array.isArray(value)
      ? [...new Set(value)].filter(
          (id): id is string => typeof id === 'string' && ROUTE_PLACES.some((p) => p.id === id),
        )
      : []
  } catch {
    return []
  }
}
function readRoute() {
  try {
    const raw = localStorage.getItem(routeKey)
    if (raw !== cachedRaw) {
      cachedRaw = raw
      cachedRoute = parseDiscoveryRoute(raw)
    }
  } catch {}
  return cachedRoute
}
function subscribeRoute(callback: () => void) {
  const storage = (e: StorageEvent) => {
    if (e.key === routeKey || e.key === null) callback()
  }
  window.addEventListener('storage', storage)
  window.addEventListener(routeEvent, callback)
  return () => {
    window.removeEventListener('storage', storage)
    window.removeEventListener(routeEvent, callback)
  }
}
function updateRoute(update: string[] | ((current: string[]) => string[])) {
  const next = typeof update === 'function' ? update(readRoute()) : update
  cachedRoute = parseDiscoveryRoute(JSON.stringify(next))
  cachedRaw = JSON.stringify(cachedRoute)
  try {
    localStorage.setItem(routeKey, cachedRaw)
  } catch {}
  window.dispatchEvent(new Event(routeEvent))
}
export function useDiscoveryRoute() {
  const route = useSyncExternalStore(subscribeRoute, readRoute, () => emptyRoute)
  return [route, updateRoute] as const
}

export { useJourneyMotion } from '../motion-preference'
