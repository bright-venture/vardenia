'use client'

import { useSyncExternalStore } from 'react'

const motionEvent = 'vardenia:motion'
const preference = 'vardenia-motion'
let memoryMotion = true
const reduced = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function motionAllowed() {
  if (typeof window === 'undefined' || reduced()) return false
  try {
    return localStorage.getItem(preference) !== 'off'
  } catch {
    return memoryMotion
  }
}

function subscribeMotion(callback: () => void) {
  const media = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  media?.addEventListener('change', callback)
  window.addEventListener('storage', callback)
  window.addEventListener(motionEvent, callback)
  return () => {
    media?.removeEventListener('change', callback)
    window.removeEventListener('storage', callback)
    window.removeEventListener(motionEvent, callback)
  }
}

const serverStill = () => false
const getMode = () => (reduced() ? 'reduced' : motionAllowed())
export function useJourneyMotion() {
  // Don't start video, timers or animations before the browser has given us
  // both preferences. Never change a saved choice while the OS overrides it.
  const mode = useSyncExternalStore(subscribeMotion, getMode, serverStill)
  const toggle = () => {
    if (reduced()) return
    memoryMotion = !motionAllowed()
    try {
      localStorage.setItem(preference, memoryMotion ? 'on' : 'off')
    } catch {}
    window.dispatchEvent(new Event(motionEvent))
  }
  return [mode === true, toggle, mode === 'reduced'] as const
}
