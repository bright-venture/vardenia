// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { ListingDetailsForm, type DetailsFormListing } from './ListingDetailsForm'
import { emptyDraft, type ListingKinds } from '../../lib/partner-listing-edit'

/**
 * Task 11 (restaurant booking, 4 December 2026): a restaurant owner uploads,
 * replaces and removes the menu (a PDF or a photo) from the listing form.
 * Restaurants only: hotels and guest houses see no menu control.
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

const RESTAURANT: ListingKinds = { hotel: false, getaway: false, seating: true }
const HOTEL: ListingKinds = { hotel: true, getaway: false, seating: false }
const GETAWAY: ListingKinds = { hotel: false, getaway: true, seating: false }
const PDF = { id: 41, url: '/media/menu-a.pdf', name: 'menu-a.pdf', mimeType: 'application/pdf' }

async function mount(kinds: ListingKinds, menu: typeof PDF | null = null) {
  const listing: DetailsFormListing = {
    id: 7,
    name: 'Em Sherif',
    kinds,
    descriptionEditable: true,
    requiredName: null,
    initial: { ...emptyDraft(), region: 'beirut', town: 'Beirut', menu },
  }
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    root = createRoot(container)
    root.render(
      <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
        <ListingDetailsForm listing={listing} locale="en" dir="ltr" showName={false} />
      </NextIntlClientProvider>,
    )
  })
}

const fileInput = () => container.querySelector<HTMLInputElement>('input[type="file"]')
const clickButton = async (name: RegExp) => {
  const button = [...container.querySelectorAll('button')].find((b) =>
    name.test(b.textContent ?? ''),
  )
  expect(button, String(name)).toBeTruthy()
  await act(async () => button!.click())
}
const save = async () => {
  await act(async () => {
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}
const choose = async (file: File) => {
  const input = fileInput()!
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('the menu control of the partner listing form', () => {
  it('is shown for a restaurant, accepting a PDF or a photo', async () => {
    await mount(RESTAURANT)
    const input = fileInput()!
    expect(input).not.toBeNull()
    const accept = input.accept.split(',')
    expect(accept).toEqual(
      expect.arrayContaining(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
    )
    expect(accept).not.toContain('image/svg+xml')
  })

  it('is not shown for a hotel or a guest house, which behave as before', async () => {
    for (const kinds of [HOTEL, GETAWAY]) {
      await mount(kinds, PDF)
      expect(fileInput()).toBeNull()
      expect(container.querySelector('a[href="/media/menu-a.pdf"]')).toBeNull()
      act(() => root?.unmount())
      container.remove()
    }
  })

  it('uploads to the media route, then saves the new menu as a media id', async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/media') {
        const form = init!.body as FormData
        expect((form.get('file') as File).name).toBe('menu.pdf')
        return jsonResponse(
          {
            doc: {
              id: 77,
              url: '/media/menu-x.pdf',
              filename: 'menu-x.pdf',
              mimeType: 'application/pdf',
            },
          },
          201,
        )
      }
      return jsonResponse({ doc: { id: 7 } })
    })
    vi.stubGlobal('fetch', fetchMock)
    await mount(RESTAURANT)
    await choose(new File(['%PDF-1.7'], 'menu.pdf', { type: 'application/pdf' }))
    // Not on the listing until saved.
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(container.querySelector('a[href="/media/menu-x.pdf"]')).not.toBeNull()
    await save()
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')!
    expect(JSON.parse(patch[1]!.body as string)).toEqual({ menu: 77 })
  })

  it('replaces the menu and removes it, each saved as an id or null', async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
      url === '/api/media'
        ? jsonResponse(
            {
              doc: {
                id: 78,
                url: '/media/menu-y.webp',
                filename: 'menu-y.webp',
                mimeType: 'image/webp',
              },
            },
            201,
          )
        : jsonResponse({ doc: { id: 7 } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await mount(RESTAURANT, PDF)
    expect(container.querySelector('a[href="/media/menu-a.pdf"]')).not.toBeNull()

    await choose(new File(['x'], 'menu.webp', { type: 'image/webp' }))
    await save()
    const patches = () =>
      fetchMock.mock.calls.filter(
        ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH',
      )
    expect(JSON.parse((patches()[0]![1] as RequestInit).body as string)).toEqual({ menu: 78 })

    await clickButton(/remove/i)
    expect(container.querySelector('a[href="/media/menu-y.webp"]')).toBeNull()
    await save()
    expect(JSON.parse((patches()[1]![1] as RequestInit).body as string)).toEqual({ menu: null })
  })

  it('says why when the server refuses the file, and keeps the old menu', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ errors: [{ message: 'Upload a photo or a PDF.' }] }, 415)),
    )
    await mount(RESTAURANT, PDF)
    await choose(new File(['x'], 'menu.exe', { type: 'application/octet-stream' }))
    expect(container.textContent).toContain('Upload a photo or a PDF.')
    expect(container.querySelector('a[href="/media/menu-a.pdf"]')).not.toBeNull()
  })

  it('refuses a file that is too large before sending it', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await mount(RESTAURANT)
    const big = new File(['x'], 'menu.pdf', { type: 'application/pdf' })
    Object.defineProperty(big, 'size', { value: 5 * 1024 * 1024 + 1 })
    await choose(big)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(container.textContent).toMatch(/5 MB/)
  })

  it.each([
    ['a 413', () => new Response('Request Entity Too Large', { status: 413 })],
    ['a non-JSON error page', () => new Response('<html>502</html>', { status: 502 })],
  ])('shows the too-large message for %s from the platform', async (_label, make) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => make()),
    )
    await mount(RESTAURANT)
    await choose(new File(['x'], 'menu.pdf', { type: 'application/pdf' }))
    const english = getMessages('en') as { partnerDetails: { menuTooLarge: string } }
    expect(container.textContent).toContain(english.partnerDetails.menuTooLarge)
  })

  it('tells the owner the real limit, 5 MB, in the hint', async () => {
    await mount(RESTAURANT)
    expect(container.textContent).toMatch(/up to 5 MB/)
    expect(container.textContent).not.toMatch(/25 MB/)
  })
})
