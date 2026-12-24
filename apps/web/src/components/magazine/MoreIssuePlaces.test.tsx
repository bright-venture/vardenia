// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MoreIssuePlaces } from './MoreIssuePlaces'

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: { count: number }) =>
    values ? `${key} ${values.count}` : key,
}))
vi.mock('../../i18n/routing', () => ({ Link: 'a' }))
vi.mock('../ListingGrid', () => ({
  ListingGrid: ({ listings }: { listings: { id: number; name: string }[] }) => (
    <ul>
      {listings.map((listing) => (
        <li key={listing.id}>{listing.name}</li>
      ))}
    </ul>
  ),
}))

let container: HTMLDivElement
let root: Root
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  await act(async () =>
    root.render(
      <MoreIssuePlaces issue="beirut-2026" region="beirut" count={8} locale="en" titleId="t" />,
    ),
  )
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.unstubAllGlobals()
})
const press = () => act(async () => container.querySelector('button')!.click())

it('fetches the rest only when asked, then shows them and moves the keyboard there', async () => {
  const fetchMock = vi.fn(async () =>
    Response.json({
      ok: true,
      places: [
        { id: 7, name: 'Seven' },
        { id: 8, name: 'Eight' },
      ],
    }),
  )
  vi.stubGlobal('fetch', fetchMock)
  expect(container.querySelector('button')!.textContent).toBe('showAllPlaces 8')
  expect(fetchMock).not.toHaveBeenCalled()
  await press()
  await vi.waitFor(() => expect(container.querySelectorAll('li')).toHaveLength(2))
  expect(fetchMock).toHaveBeenCalledWith('/read/issue/beirut-2026/places/en/beirut')
  expect(container.querySelector('button')).toBeNull()
  expect(document.activeElement?.contains(container.querySelector('ul'))).toBe(true)
})

it('says so when it fails and can be pressed again', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ ok: false }, { status: 500 })),
  )
  await press()
  expect(container.querySelector('[role="alert"]')!.textContent).toBe('placesFailed')
  expect(container.querySelector('button')!.textContent).toBe('showAllPlaces 8')
})
