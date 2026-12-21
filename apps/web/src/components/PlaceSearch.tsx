'use client'

import { useEffect, useId, useRef, useState } from 'react'
import type { PlaceResult } from '@vardenia/core'
import { fetchSuggestions, MIN_QUERY, type Suggestion } from '../lib/place-search'
import { INPUT } from './formStyles'

/**
 * "Search the place on Google Maps". Picking a suggestion reads the place on the
 * server (/place-lookup) and hands the result to `onPick`; the caller fills its
 * fields from it. Without the browser key the box says search is unavailable
 * and the form keeps its manual fields.
 */

const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY ?? ''
const ARABIC = /[\u0600-\u06FF]/

export function PlaceSearch({
  onPick,
  language = 'en',
  className = INPUT,
  placeholder = 'Search the place on Google Maps',
  unavailableText = 'Place search is unavailable. Enter the place by hand.',
  outsideText = 'That place is outside Lebanon.',
  failedText = 'We could not read that place. Try again.',
}: {
  onPick: (place: PlaceResult) => void
  language?: string
  className?: string
  placeholder?: string
  unavailableText?: string
  outsideText?: string
  failedText?: string
}) {
  const id = useId()
  const [text, setText] = useState('')
  const [options, setOptions] = useState<Suggestion[]>([])
  const [note, setNote] = useState<string | null>(null)
  const token = useRef(crypto.randomUUID())
  const latest = useRef(0)
  // The label of the place just picked: putting it in the box must not search
  // again and reopen the list over the fields below (21 December 2026).
  const picked = useRef<string | null>(null)

  useEffect(() => {
    if (!KEY || text.trim().length < MIN_QUERY || text === picked.current) {
      setOptions([])
      return
    }
    const run = ++latest.current
    const timer = setTimeout(async () => {
      const found = await fetchSuggestions(text, { key: KEY, token: token.current, language })
      if (run === latest.current) setOptions(found)
    }, 250)
    return () => clearTimeout(timer)
  }, [text, language])

  async function pick(option: Suggestion) {
    latest.current++ // a search still on its way is dropped
    picked.current = option.label
    setOptions([])
    setText(option.label)
    setNote(null)
    try {
      const response = await fetch(
        `/place-lookup?id=${encodeURIComponent(option.placeId)}&token=${token.current}`,
      )
      const body = (await response.json()) as { ok?: boolean; error?: string; place?: PlaceResult }
      if (body.ok && body.place) {
        // Some places have only an Arabic address, even read in English: outside
        // Arabic, the suggestion picked (Google's own words for it) reads better.
        const arabicOnly =
          language !== 'ar' && ARABIC.test(body.place.address) && !ARABIC.test(option.label)
        onPick(arabicOnly ? { ...body.place, address: option.label } : body.place)
        token.current = crypto.randomUUID() // a session ends with the pick
        return
      }
      setNote(body.error === 'outside-lebanon' ? outsideText : failedText)
    } catch {
      setNote(failedText)
    }
  }

  if (!KEY) return <p className="text-ink-500 text-xs">{unavailableText}</p>

  return (
    <div
      className="relative"
      // Clicking or tabbing away closes the list; a click on an option stays inside.
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOptions([])
      }}
    >
      <input
        type="text"
        role="combobox"
        aria-expanded={options.length > 0}
        aria-controls={`${id}-list`}
        autoComplete="off"
        className={className}
        value={text}
        placeholder={placeholder}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOptions([])
        }}
      />
      {options.length > 0 ? (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="border-ink-100 bg-surface-base absolute z-10 mt-1 w-full overflow-hidden rounded-md border shadow-md"
        >
          {options.map((option) => (
            <li key={option.placeId} role="option" aria-selected={false}>
              <button
                type="button"
                className="hover:bg-surface-sunken w-full px-3 py-2 text-start text-sm"
                onClick={() => void pick(option)}
              >
                {option.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {note ? <p className="text-state-danger mt-1.5 text-xs">{note}</p> : null}
    </div>
  )
}
