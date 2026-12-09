// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import type { Locale } from '@vardenia/i18n'
import { PHOTOS_NOT_NOW_KEY, PhotosStep } from './PhotosStep'

/** The partner dashboard's photo step (8 December 2026). */

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let container: HTMLDivElement

async function mount(component: ReactNode, locale: Locale = 'en') {
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    root = createRoot(container)
    root.render(
      <NextIntlClientProvider locale={locale} messages={getMessages(locale)}>
        {component}
      </NextIntlClientProvider>,
    )
  })
}

const button = (text: string) =>
  [...container.querySelectorAll('button')].find((b) => b.textContent === text)!

const ONE = [{ id: 7, name: 'Cafe Nour' }]

beforeEach(() => window.sessionStorage.clear())
afterEach(() => {
  act(() => root?.unmount())
  container?.remove()
  vi.unstubAllGlobals()
})

describe('PhotosStep', () => {
  it('asks for the photos, as a labelled modal dialog', async () => {
    await mount(<PhotosStep listings={ONE} locale="en" />)
    const dialog = container.querySelector('[role="dialog"]')!
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.textContent).toContain('Add your photos')
    expect(button('Add photos now')).toBeTruthy()
    expect(button('Not now')).toBeTruthy()
  })

  it('shows nothing when every listing has its photos', async () => {
    await mount(<PhotosStep listings={[]} locale="en" />)
    expect(container.querySelector('[role="dialog"]')).toBeNull()
  })

  it('closes on Not now and stays closed for this visit', async () => {
    await mount(<PhotosStep listings={ONE} locale="en" />)
    await act(async () => button('Not now').click())
    expect(container.querySelector('[role="dialog"]')).toBeNull()
    expect(window.sessionStorage.getItem(PHOTOS_NOT_NOW_KEY)).toBe('1')
    act(() => root?.unmount())
    container.remove()
    await mount(<PhotosStep listings={ONE} locale="en" />)
    expect(container.querySelector('[role="dialog"]')).toBeNull()
  })

  it('opens the upload page for the listing on Add photos now', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, url: 'https://vardenia.test/place-uploads#t=x&later=1' }),
    }))
    vi.stubGlobal('fetch', fetchMock)
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    await mount(<PhotosStep listings={ONE} locale="ar" />, 'ar')
    await act(async () => (container.querySelector('button') as HTMLButtonElement).click())
    expect(fetchMock).toHaveBeenCalledWith(
      '/partner-data/photo-link',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ businessId: 7, locale: 'ar' }),
      }),
    )
    expect(assign).toHaveBeenCalledWith('https://vardenia.test/place-uploads#t=x&later=1')
  })

  it('names each listing when the owner has several missing photos', async () => {
    await mount(
      <PhotosStep
        listings={[
          { id: 7, name: 'Cafe Nour' },
          { id: 8, name: 'Cafe Two' },
        ]}
        locale="en"
      />,
    )
    expect(button('Add photos for Cafe Nour')).toBeTruthy()
    expect(button('Add photos for Cafe Two')).toBeTruthy()
  })

  it('says why it failed and keeps the step open', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500, json: async () => ({ ok: false }) })),
    )
    await mount(<PhotosStep listings={ONE} locale="en" />)
    await act(async () => button('Add photos now').click())
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'could not open the photo page',
    )
    expect(container.querySelector('[role="dialog"]')).not.toBeNull()
  })
})
