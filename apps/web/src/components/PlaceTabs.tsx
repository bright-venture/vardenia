'use client'

import { usePathname } from 'next/navigation'

/**
 * One tab per place, above the dashboard tabs, for an owner with two or more
 * (11 December 2026, lib/partner-place). The tabs under it show the chosen
 * place; Branches and Add-ons are account-wide, so there no place is marked
 * and choosing one opens its bookings.
 *
 * Plain links to GET /partner-data/place, which checks the place is the
 * owner's, stores the choice and comes back here. Wraps onto more lines rather
 * than scrolling, so every place stays in view on a phone.
 */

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

  return (
    <nav aria-label={label} className="mt-8">
      <p className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.16em]">{label}</p>
      <ul className="mt-3 flex flex-wrap gap-2">
        {places.map((place) => {
          const current = !accountWide && String(place.id) === selected
          return (
            <li key={place.id}>
              <a
                href={`/partner-data/place?id=${encodeURIComponent(String(place.id))}&next=${encodeURIComponent(back)}`}
                aria-current={current ? 'page' : undefined}
                className={`focus-visible:outline-gold-500 inline-flex min-h-11 items-center rounded-md border px-4 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  current
                    ? 'border-cedar-900 bg-cedar-900 text-surface-base'
                    : 'border-ink-100 text-ink-700 hover:border-ink-500 hover:text-ink-900'
                }`}
              >
                <span dir="auto">{place.name}</span>
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
