'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Link, useRouter } from '../i18n/routing'
import { INSTANT_MIN, rankRows, type SearchRow } from '../lib/instant-search'

/**
 * The search box with results as you type (21 December 2026).
 *
 * The search index (/search-index, lib/search-index) is fetched once per
 * language, on first focus, and searched in the browser on every keystroke:
 * no server call per letter, so results appear at once. Enter (or "See all
 * results") opens the full results page by client navigation, without a page
 * reload. Without JavaScript it is the plain form it renders, a GET to /search.
 */

const indexes = new Map<string, Promise<SearchRow[]>>()

function loadIndex(locale: string): Promise<SearchRow[]> {
  let found = indexes.get(locale)
  if (!found) {
    found = fetch(`/search-index?locale=${encodeURIComponent(locale)}`)
      .then((response) => (response.ok ? response.json() : { rows: [] }))
      .then((body: { rows?: SearchRow[] }) => body.rows ?? [])
      .catch(() => {
        indexes.delete(locale) // try again on the next focus
        return []
      })
    indexes.set(locale, found)
  }
  return found
}

export function InstantSearch({
  locale,
  action,
  initial = '',
  autoFocus = false,
  inputClassName,
  label,
  placeholder,
  minLength,
  required,
  seeAll,
  children,
}: {
  locale: string
  action: string
  initial?: string
  autoFocus?: boolean
  inputClassName: string
  label: string
  placeholder: string
  minLength?: number
  required?: boolean
  /** "See all results for "{query}"" with `{query}` in it. */
  seeAll: string
  /** The submit button. */
  children: React.ReactNode
}) {
  const id = useId()
  const router = useRouter()
  const [text, setText] = useState(initial)
  const [rows, setRows] = useState<SearchRow[] | null>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const input = useRef<HTMLInputElement>(null)

  const results = rows ? rankRows(rows, text) : []
  const query = text.trim()
  // The results, then "See all results" as the last option.
  const count = query.length >= INSTANT_MIN ? results.length + 1 : 0
  const shown = open && count > 0

  // A box focused on load (the search page) gets no focus event after
  // hydration: load the index now, so the first letter already finds.
  useEffect(() => {
    if (autoFocus) void loadIndex(locale).then(setRows)
  }, [autoFocus, locale])

  function load() {
    if (rows === null) void loadIndex(locale).then(setRows)
  }

  function searchAll() {
    if (query.length < INSTANT_MIN) return
    setOpen(false)
    router.push(`/search?q=${encodeURIComponent(query)}`)
  }

  function go(index: number) {
    if (index === results.length) return searchAll()
    const row = results[index]
    if (!row) return
    setOpen(false)
    router.push(row.h)
  }

  return (
    <form
      action={action}
      method="get"
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        if (active >= 0) go(active)
        else searchAll()
      }}
    >
      <label htmlFor={`${id}-q`} className="sr-only">
        {label}
      </label>
      <div
        className="relative"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false)
        }}
      >
        <div className="vd-field-group border-ink-300 bg-surface-raised flex items-stretch overflow-hidden rounded-md border transition-colors">
          <input
            ref={input}
            id={`${id}-q`}
            type="search"
            // An Arabic name typed on an English page reads right to left.
            dir="auto"
            name="q"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={shown}
            aria-controls={`${id}-list`}
            aria-activedescendant={shown && active >= 0 ? `${id}-option-${active}` : undefined}
            autoComplete="off"
            value={text}
            autoFocus={autoFocus}
            minLength={minLength}
            required={required}
            maxLength={80}
            placeholder={placeholder}
            className={inputClassName}
            onFocus={() => {
              load()
              setOpen(true)
            }}
            onChange={(event) => {
              load()
              setText(event.target.value)
              setActive(-1)
              setOpen(true)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setOpen(false)
              } else if (event.key === 'ArrowDown' && count > 0) {
                event.preventDefault()
                setOpen(true)
                setActive((current) => (current + 1) % count)
              } else if (event.key === 'ArrowUp' && count > 0) {
                event.preventDefault()
                setActive((current) => (current <= 0 ? count - 1 : current - 1))
              }
            }}
          />
          {children}
        </div>
        {shown ? (
          <ul
            id={`${id}-list`}
            role="listbox"
            aria-label={label}
            className="border-ink-100 bg-surface-base absolute inset-x-0 z-20 mt-1 overflow-hidden rounded-md border text-start shadow-md"
          >
            {results.map((row, index) => (
              <li
                key={`${row.h}-${row.n}`}
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={index === active}
                className={index === active ? 'bg-surface-sunken' : undefined}
              >
                <Link
                  href={row.h}
                  tabIndex={-1}
                  className="hover:bg-surface-sunken block px-4 py-3"
                  onClick={() => setOpen(false)}
                >
                  <span dir="auto" className="text-ink-900 block font-semibold">
                    {row.d ?? row.n}
                  </span>
                  {row.p ? (
                    <span dir="auto" className="text-ink-500 block text-sm">
                      {row.p}
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
            <li
              id={`${id}-option-${results.length}`}
              role="option"
              aria-selected={active === results.length}
              className={`border-ink-100 border-t ${active === results.length ? 'bg-surface-sunken' : ''}`}
            >
              <button
                type="button"
                tabIndex={-1}
                className="text-ink-900 hover:bg-surface-sunken w-full px-4 py-3 text-start text-sm font-semibold"
                onClick={searchAll}
              >
                {seeAll.replace('{query}', query)}
              </button>
            </li>
          </ul>
        ) : null}
      </div>
    </form>
  )
}
