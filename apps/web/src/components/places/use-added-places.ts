'use client'

import { useEffect, useRef } from 'react'
import type { AddedPlace } from './form-model'
import {
  numbersUrl,
  parseNumbersResponse,
  type NumbersIssue,
  type NumbersQuery,
} from './use-place-numbers'

/**
 * Keeps the places already on the form's list honest (1 December 2026).
 *
 * The free-places refresh only watches the place the owner is choosing now.
 * A place added earlier, maybe in another issue or region, could be taken by
 * another owner meanwhile, and the owner would only learn at Submit. This asks
 * for the free slots of each added place's own block every `refreshMs` (once
 * per block, however many places it holds) and reports the ones that are no
 * longer free. The server still decides at Submit.
 */

/** Where an added place is asked: its issue's block, by city or governorate. */
export function addedPlaceQuery(place: AddedPlace): NumbersQuery {
  return place.issue.coverage === 'governorate'
    ? { issueId: place.issue.issueId, city: place.city }
    : { issueId: place.issue.issueId, governorate: place.governorate }
}

/** True while the issue's answer still offers the place's number in its layout. */
export function placeIsFree(issues: readonly NumbersIssue[], place: AddedPlace): boolean {
  const issue = issues.find((i) => i.issueId === place.issue.issueId)
  const layout = issue?.layouts.find((l) => l.layout === place.layout)
  return Boolean(layout?.slots.some((slot) => slot.number === place.number))
}

export function useAddedPlaces(
  places: readonly AddedPlace[],
  refreshMs: number,
  onTaken: (taken: AddedPlace[]) => void,
) {
  const latest = useRef({ places, onTaken })
  useEffect(() => {
    latest.current = { places, onTaken }
  })
  const watching = places.length > 0

  useEffect(() => {
    if (!watching) return
    let running = false
    let stopped = false
    const run = async () => {
      if (running || stopped || document.hidden) return
      running = true
      try {
        const asked = latest.current.places
        const urls = new Map<string, AddedPlace[]>()
        for (const place of asked) {
          const url = numbersUrl(addedPlaceQuery(place))
          urls.set(url, [...(urls.get(url) ?? []), place])
        }
        const taken: AddedPlace[] = []
        await Promise.all(
          [...urls].map(async ([url, group]) => {
            try {
              const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin' })
              if (!response.ok) return
              const issues = parseNumbersResponse(await response.json())
              // An unreadable answer proves nothing: the place stays.
              if (!issues) return
              for (const place of group) if (!placeIsFree(issues, place)) taken.push(place)
            } catch {
              // A failed refresh keeps the list as it is.
            }
          }),
        )
        if (!stopped && taken.length > 0) latest.current.onTaken(taken)
      } finally {
        running = false
      }
    }
    const timer = setInterval(() => void run(), refreshMs)
    const onVisible = () => void run()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [watching, refreshMs])
}
