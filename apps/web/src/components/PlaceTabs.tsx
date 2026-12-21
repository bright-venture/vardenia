'use client'

import { useEffect, useRef, type KeyboardEvent } from 'react'
import { usePathname } from 'next/navigation'
import { Check, ChevronDown } from 'lucide-react'

// Account-wide pages have no active venue. Picking one returns to its dashboard.
const ACCOUNT_WIDE = /\/partner\/(branches|add-ons)(\/|$)/

export function PlaceTabs({
  places,
  selected,
  label,
}: {
  places: { id: number | string; name: string }[]
  selected: string | null
  label: string
}) {
  const pathname = usePathname() ?? '/partner'
  const accountWide = ACCOUNT_WIDE.test(pathname)
  // A single statement belongs to one place: switching goes back to the list.
  const back = accountWide
    ? pathname.replace(ACCOUNT_WIDE, '/partner')
    : pathname.replace(/\/partner\/statements\/.+$/, '/partner/statements')
  const current = accountWide ? undefined : places.find((place) => String(place.id) === selected)
  // Keep the checkmark visible even when the list needs to scroll.
  const options = current ? [current, ...places.filter((place) => place !== current)] : places
  const picker = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    const closeOutside = (event: Event) => {
      const el = picker.current
      if (el?.open && event.target instanceof Node && !el.contains(event.target)) el.open = false
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
    }
  }, [])

  function closePicker() {
    if (!picker.current) return
    picker.current.open = false
    picker.current.querySelector('summary')?.focus()
  }

  function navigate(event: KeyboardEvent<HTMLDetailsElement>) {
    const el = event.currentTarget
    if (event.key === 'Escape' && el.open) {
      closePicker()
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    el.open = true
    const choices = Array.from(el.querySelectorAll('button'))
    const index = choices.findIndex((button) => button === event.target)
    const next = event.key === 'ArrowDown' ? index + 1 : index < 0 ? -1 : index - 1
    choices.at(next % choices.length)?.focus()
  }

  return (
    <details ref={picker} className="partner-place" onKeyDown={navigate}>
      <summary>
        <span>
          {current && <span className="sr-only">{label} </span>}
          <bdi>{current?.name ?? label}</bdi>
        </span>
        <ChevronDown aria-hidden size={18} />
      </summary>
      <form action="/partner-data/place" method="get" aria-label={label}>
        <input type="hidden" name="next" value={back} />
        {options.map((place) => (
          <button
            type={place === current ? 'button' : 'submit'}
            onClick={place === current ? closePicker : undefined}
            key={place.id}
            name="id"
            value={place.id}
            aria-current={place === current ? 'true' : undefined}
          >
            <bdi>{place.name}</bdi>
            {place === current && <Check aria-hidden size={18} strokeWidth={2.25} />}
          </button>
        ))}
      </form>
    </details>
  )
}
