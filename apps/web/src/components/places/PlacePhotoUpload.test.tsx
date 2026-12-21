// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'

// The canvas half of photo handling needs a real browser.
vi.mock('./photos', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./photos')>()
  return { ...actual, preparePhoto: vi.fn(async (file: File) => file) }
})

import { PlacePhotoUpload, __resetCapturedToken } from './PlacePhotoUpload'

const m = getMessages('en').magazinePlaces.upload

describe('PlacePhotoUpload', () => {
  let container: HTMLDivElement
  let root: Root
  /** The photo uploads (POST /place-uploads). */
  let fetchMock: ReturnType<typeof vi.fn>
  /** The check the page makes when it opens (POST /place-submissions/status). */
  let statusMock: ReturnType<typeof vi.fn>

  const mount = async (hash: string) => {
    window.history.replaceState(null, '', `/en/magazine-places/upload${hash}`)
    await act(async () =>
      root.render(
        <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
          <PlacePhotoUpload />
        </NextIntlClientProvider>,
      ),
    )
  }
  const input = (slot: string) =>
    container.querySelector<HTMLInputElement>(`input[name="${slot}"]`)!
  const pick = async (el: HTMLInputElement, file: File) => {
    Object.defineProperty(el, 'files', { configurable: true, value: [file] })
    await act(async () => {
      el.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }
  const png = () => new File([new Uint8Array([1])], 'a.png', { type: 'image/png' })
  const ok = (logo: boolean, hero: boolean) =>
    new Response(JSON.stringify({ ok: true, logoReceived: logo, heroReceived: hero }))
  const status = (live: boolean, logo = false, hero = false) =>
    new Response(JSON.stringify({ ok: true, logoReceived: logo, heroReceived: hero, live }))

  beforeEach(() => {
    __resetCapturedToken()
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    fetchMock = vi.fn(async () => ok(true, false))
    statusMock = vi.fn(async () => status(true))
    vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
      url === '/place-submissions/status' ? statusMock(url, init) : fetchMock(url, init),
    )
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
  })

  it('reads the token from the fragment and removes it from the address bar at once', async () => {
    await mount('#t=secret-token')
    expect(window.location.hash).toBe('')
    expect(window.location.href).not.toContain('secret-token')
    expect(container.innerHTML).not.toContain('secret-token')
    expect(input('logo')).toBeTruthy()
    expect(input('hero')).toBeTruthy()
  })

  it('posts the file with the remembered token (body, not URL) and shows received', async () => {
    await mount('#t=secret-token')
    await pick(input('logo'), png())
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/place-uploads')
    const form = init.body as FormData
    expect(form.get('sessionToken')).toBe('secret-token')
    expect(form.get('slot')).toBe('logo')
    expect(container.querySelector('[data-slot-state="received"]')!.textContent).toBe(m.received)
    expect(container.querySelector('input[name="hero"]')).toBeTruthy()
  })

  it('shows its own button, the chosen file and its preview, never "No file chosen"', async () => {
    const created: string[] = []
    const url = URL as unknown as Record<string, unknown>
    url.createObjectURL = () => {
      created.push(`blob:preview-${created.length}`)
      return created.at(-1)!
    }
    url.revokeObjectURL = () => {}
    onTestFinished(() => {
      delete url.createObjectURL
      delete url.revokeObjectURL
    })
    await mount('#t=tok')
    const slot = () => input('logo').parentElement!
    expect(slot().textContent).toContain(m.choose)
    expect(slot().textContent).toContain(m.noFile)
    await pick(
      input('logo'),
      new File([new Uint8Array([1])], 'cedar-logo.png', { type: 'image/png' }),
    )
    expect(slot().querySelector('[data-picked]')?.textContent).toBe('cedar-logo.png')
    expect(slot().querySelector('[data-picked] img')?.getAttribute('src')).toBe('blob:preview-0')
    expect(slot().textContent).toContain(m.replace)
    expect(slot().textContent).not.toContain(m.noFile)
    // The browser's own file box is there for the picker but hidden.
    expect(input('logo').className).toContain('sr-only')
  })

  it('still shows the file name where a preview cannot be made', async () => {
    await mount('#t=tok')
    await pick(
      input('logo'),
      new File([new Uint8Array([1])], 'cedar-logo.png', { type: 'image/png' }),
    )
    const picked = input('logo').parentElement!.querySelector('[data-picked]')
    expect(picked?.textContent).toBe('cedar-logo.png')
  })

  it('shows the second slot on its own, and a thank-you once both are in', async () => {
    await mount('#t=tok')
    await pick(input('logo'), png())
    fetchMock.mockResolvedValueOnce(ok(true, true))
    await pick(input('hero'), png())
    expect(container.textContent).toContain(m.bothDone)
  })

  it('shows a plain failure for one slot and lets the owner try again', async () => {
    await mount('#t=tok')
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 415 }))
    await pick(input('hero'), png())
    expect(container.textContent).toContain(m.badFile)
    expect(container.querySelector('[data-slot-state="received"]')).toBeNull()
    fetchMock.mockResolvedValueOnce(ok(false, true))
    await pick(input('hero'), png())
    expect(container.textContent).not.toContain(m.badFile)
    expect(container.querySelector('[data-slot-state="received"]')).toBeTruthy()
  })

  it('retries only the interrupted photo without resending the logo', async () => {
    await mount('#t=tok')
    await pick(input('logo'), png())
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 503 }))
    await pick(input('hero'), png())
    expect(container.querySelectorAll('[data-slot-state="received"]')).toHaveLength(1)
    fetchMock.mockResolvedValueOnce(ok(true, true))
    await act(async () => container.querySelector('button')!.click())
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(container.querySelectorAll('[data-slot-state="received"]')).toHaveLength(2)
    expect(container.querySelector('button')).toBeNull()
  })

  it('says the link is dead when there is no token', async () => {
    await mount('')
    expect(container.querySelector('[data-upload-dead]')).toBeTruthy()
    expect(container.textContent).toContain(m.deadTitle)
    expect(container.querySelector('input[type="file"]')).toBeNull()
  })

  it('says the link is dead when the server answers 404', async () => {
    await mount('#t=old')
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 404 }))
    await pick(input('logo'), png())
    expect(container.querySelector('[data-upload-dead]')).toBeTruthy()
    expect(container.querySelector('input[type="file"]')).toBeNull()
  })

  describe('an ended link says so as soon as it is opened', () => {
    it('asks the server once, with the token in the body', async () => {
      await mount('#t=secret-token')
      expect(statusMock).toHaveBeenCalledTimes(1)
      const [url, init] = statusMock.mock.calls[0] as [string, RequestInit]
      expect(url).toBe('/place-submissions/status')
      expect(JSON.parse(init.body as string)).toEqual({ sessionToken: 'secret-token' })
    })

    it.each([
      ['unknown or closed (404)', () => new Response('{}', { status: 404 })],
      ['past its time', () => status(false)],
    ])('a form link that is %s', async (_, answer) => {
      statusMock.mockImplementation(async () => answer())
      await mount('#t=old')
      expect(container.querySelector('[data-upload-dead]')).toBeTruthy()
      expect(container.textContent).toContain(m.dead)
      expect(container.querySelector('[data-later]')).toBeNull()
      expect(container.querySelector('input[type="file"]')).toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('an emailed link that has ended or was replaced', async () => {
      statusMock.mockImplementation(async () => new Response('{}', { status: 404 }))
      await mount('#t=old&later=1')
      expect(container.textContent).toContain(m.laterDead)
      expect(container.querySelector('input[type="file"]')).toBeNull()
      // No form to go back to: the page's "Return to the listing form" stays hidden.
      expect(container.querySelector('[data-upload-dead][data-later]')).toBeTruthy()
    })

    it('shows the photo buttons when the check fails on the network', async () => {
      statusMock.mockImplementation(async () => new Response('{}', { status: 503 }))
      await mount('#t=tok')
      expect(input('logo')).toBeTruthy()
    })
  })

  it('has no visible string left as a raw key', async () => {
    await mount('#t=tok')
    expect(container.textContent).not.toMatch(/magazinePlaces\./)
  })

  describe("the emailed link (I'll add photos later)", () => {
    it('thanks the owner once the server has both, counting a photo already on the listing', async () => {
      fetchMock.mockImplementation(async () => ok(true, true))
      await mount('#t=abc&later=1')
      expect(window.location.hash).toBe('')
      await pick(input('hero'), png())
      expect(container.textContent).toContain(m.laterDone)
      expect(container.textContent).not.toContain(m.bothDone)
      // The link is closed now: no "Choose another" that would only fail.
      expect(container.querySelector('input[type="file"]')).toBeNull()
      expect(container.textContent).not.toContain(m.replace)
    })

    it('says the photos go to the listing, not to a form on a computer', async () => {
      await mount('#t=abc&later=1')
      expect(container.textContent).toContain(m.laterIntro)
      expect(container.textContent).not.toContain(m.intro)
    })

    it('keeps the photo buttons after the first photo, until both are in', async () => {
      fetchMock.mockImplementation(async () => ok(true, false))
      await mount('#t=abc&later=1')
      await pick(input('logo'), png())
      expect(container.querySelector('[data-slot-state="received"]')).toBeTruthy()
      expect(input('hero')).toBeTruthy()
      expect(container.textContent).not.toContain(m.laterDone)
    })

    it('says how to get a new link when it has ended', async () => {
      fetchMock.mockImplementation(async () => new Response('{}', { status: 404 }))
      await mount('#t=abc&later=1')
      await pick(input('hero'), png())
      expect(container.textContent).toContain(m.laterDead)
    })

    it('a form link still sends the owner back to the computer', async () => {
      fetchMock.mockImplementation(async () => ok(true, true))
      await mount('#t=abc')
      expect(container.textContent).toContain(m.intro)
      await pick(input('logo'), png())
      expect(container.textContent).not.toContain(m.laterDone)
    })
  })
})
