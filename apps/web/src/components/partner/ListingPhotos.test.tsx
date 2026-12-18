// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { ListingPhotos } from './ListingPhotos'
import { toOwnerPhoto, type OwnerListingPhotos } from '../../lib/partner-listing-photos'

/**
 * An owner changes their own photos on Listing details (9 December 2026):
 * each change uploads to /api/media, then saves that one field on the
 * listing. The main photo can be replaced, never removed.
 */

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../i18n/routing', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))

let root: Root | undefined
let container: HTMLDivElement

afterEach(() => {
  act(() => root?.unmount())
  container?.remove()
  root = undefined
  vi.unstubAllGlobals()
})

const photo = (id: number) => ({ id, url: `/media/p${id}.webp` })

const LISTING: OwnerListingPhotos = {
  id: 7,
  name: 'Em Sherif',
  hero: photo(1),
  logo: photo(2),
  gallery: [photo(3), photo(4), photo(5)],
  galleryLimit: 2,
}

/** fetch: /api/media answers a new media row; the listing PATCH answers ok. */
function stubFetch() {
  const calls: { url: string; body: unknown }[] = []
  let next = 50
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/media') {
        calls.push({ url, body: 'file' })
        const id = next++
        return new Response(JSON.stringify({ doc: { id, url: `/media/new${id}.webp` } }), {
          status: 201,
        })
      }
      calls.push({ url, body: JSON.parse(String(init?.body)) })
      return new Response(JSON.stringify({ doc: {} }), { status: 200 })
    }),
  )
  return calls
}

async function mount(listing: OwnerListingPhotos = LISTING) {
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    root = createRoot(container)
    root.render(
      <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
        <ListingPhotos listing={listing} showName={false} />
      </NextIntlClientProvider>,
    )
  })
}

const input = (slot: string) =>
  container.querySelector<HTMLInputElement>(`input[data-photo-input="${slot}"]`)!

async function choose(slot: string, count = 1) {
  const files = Array.from(
    { length: count },
    (_, i) => new File(['x'], `p${i}.jpg`, { type: 'image/jpeg' }),
  )
  const el = input(slot)
  Object.defineProperty(el, 'files', { value: files, configurable: true })
  await act(async () => {
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

const button = (label: RegExp) =>
  [...container.querySelectorAll('button')].find((b) =>
    label.test(b.getAttribute('aria-label') ?? b.textContent ?? ''),
  )!

describe('ListingPhotos', () => {
  it('replaces the main photo: uploads, then saves heroImage alone', async () => {
    const calls = stubFetch()
    await mount()
    await choose('heroImage')
    expect(calls).toEqual([
      { url: '/api/media', body: 'file' },
      { url: '/api/businesses/7?depth=0', body: { heroImage: 50 } },
    ])
    expect(container.textContent).toContain('Saved.')
  })

  it('offers no way to remove the main photo, but does for the logo', async () => {
    stubFetch()
    await mount()
    const removes = [...container.querySelectorAll('button')].filter((b) =>
      /^Remove/.test(b.getAttribute('aria-label') ?? b.textContent ?? ''),
    )
    // The logo's Remove plus one per gallery photo; none for the main photo.
    expect(removes).toHaveLength(1 + LISTING.gallery.length)
  })

  it('removes the logo by saving it as null', async () => {
    const calls = stubFetch()
    await mount()
    const logoRemove = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Remove' && !b.getAttribute('aria-label'),
    )!
    await act(async () => logoRemove.click())
    expect(calls).toEqual([{ url: '/api/businesses/7?depth=0', body: { logo: null } }])
  })

  it('adds several gallery photos at the end, in one save', async () => {
    const calls = stubFetch()
    await mount()
    await choose('gallery', 2)
    expect(calls.at(-1)).toEqual({
      url: '/api/businesses/7?depth=0',
      body: { gallery: [3, 4, 5, 50, 51] },
    })
  })

  it('moves and removes gallery photos, saving the new order', async () => {
    const calls = stubFetch()
    await mount()
    const earlier = button(/^Move earlier: Photo 2/)
    earlier.focus()
    await act(async () => earlier.click())
    expect(
      document.activeElement?.closest('[data-gallery-photo]')?.getAttribute('data-gallery-photo'),
    ).toBe('4')
    expect(document.activeElement?.hasAttribute('disabled')).toBe(false)
    expect(calls.at(-1)?.body).toEqual({ gallery: [4, 3, 5] })
    await act(async () => button(/^Remove: Photo 1/).click())
    expect(calls.at(-1)?.body).toEqual({ gallery: [3, 5] })
  })

  it('marks photos past the tier limit as saved but not shown', async () => {
    stubFetch()
    await mount()
    expect(container.textContent).toContain('Saved, but not shown')
    expect(container.querySelectorAll('[data-gallery-photo]')).toHaveLength(3)
  })

  it('shows the server refusal and keeps the old photo', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url === '/api/media'
          ? new Response(JSON.stringify({ doc: { id: 60, url: '/m.webp' } }), { status: 201 })
          : new Response(JSON.stringify({ errors: [{ message: 'Not yours.' }] }), { status: 403 }),
      ),
    )
    await mount()
    await choose('logo')
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Not yours.')
    expect(container.querySelector('img[alt="Logo"]')?.getAttribute('src')).toBe('/media/p2.webp')
  })
})

describe('toOwnerPhoto', () => {
  it('prefers the thumbnail and skips rows with no address', () => {
    expect(
      toOwnerPhoto({ id: 1, url: '/a.webp', sizes: { thumbnail: { url: '/t.webp' } } }),
    ).toEqual({ id: 1, url: '/t.webp' })
    expect(toOwnerPhoto({ id: 1, url: '/a.webp' })).toEqual({ id: 1, url: '/a.webp' })
    expect(toOwnerPhoto(5)).toBeNull()
    expect(toOwnerPhoto({ id: 1 })).toBeNull()
  })
})
