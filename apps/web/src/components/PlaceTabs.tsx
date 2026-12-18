'use client'

import { usePathname } from 'next/navigation'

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

  return (
    <form action="/partner-data/place" method="get">
      <input type="hidden" name="next" value={back} />
      <select
        name="id"
        className="partner-place"
        aria-label={label}
        value={accountWide ? '' : (selected ?? '')}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
      >
        <option value="" disabled>
          {label}
        </option>
        {places.map((place) => (
          <option key={place.id} value={place.id} dir="auto">
            {place.name}
          </option>
        ))}
      </select>
    </form>
  )
}
