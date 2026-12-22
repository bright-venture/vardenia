// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import type { Locale } from '@vardenia/i18n'
import { categoryOfKind } from '@vardenia/core/taxonomy'
import { categoryLabel } from '../../lib/labels'

// The canvas half of photo handling needs a real browser; here a photo passes
// through unchanged so the form logic around it can be exercised.
vi.mock('./photos', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./photos')>()
  return { ...actual, preparePhoto: vi.fn(async (file: File) => file) }
})

// A fake bot check: every mount draws a new token, a reset draws another.
const turnstile = vi.hoisted(() => ({ n: 0, resets: 0 }))
vi.mock('../Turnstile', async () => {
  const React = await import('react')
  return {
    isTurnstileEnabled: () => true,
    Turnstile: ({
      onToken,
      handle,
    }: {
      onToken: (token: string | null) => void
      handle?: { current: { reset: () => void } | null }
    }) => {
      React.useImperativeHandle(
        handle,
        () => ({
          reset: () => {
            turnstile.resets += 1
            onToken(null)
            onToken(`ts-${++turnstile.n}`)
          },
        }),
        [onToken],
      )
      React.useEffect(() => {
        onToken(`ts-${++turnstile.n}`)
      }, [onToken])
      return null
    },
  }
})

vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn(async () => 'data:image/png;base64,QRQR') },
}))

import QRCode from 'qrcode'
import { PlaceSubmissionForm } from './PlaceSubmissionForm'

const wrap = (locale: Locale, salesView = false, printTitleMax = 0) => (
  <NextIntlClientProvider locale={locale} messages={getMessages(locale)} timeZone="Asia/Beirut">
    <PlaceSubmissionForm locale={locale} salesView={salesView} printTitleMax={printTitleMax} />
  </NextIntlClientProvider>
)

const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html')

describe('PlaceSubmissionForm, first paint', () => {
  it('runs left to right in English and right to left in Arabic', () => {
    const en = doc(renderToStaticMarkup(wrap('en')))
    expect(en.querySelector('[data-place-form]')!.getAttribute('dir')).toBe('ltr')
    const ar = doc(renderToStaticMarkup(wrap('ar')))
    expect(ar.querySelector('[data-place-form]')!.getAttribute('dir')).toBe('rtl')
    expect(ar.body.textContent).toContain(getMessages('ar').magazinePlaces.flow.next)
  })

  it('opens on the issue and displays one part at a time without the live preview', () => {
    const page = doc(renderToStaticMarkup(wrap('en')))
    expect(page.querySelectorAll('[data-part]')).toHaveLength(7)
    expect(page.querySelectorAll('[data-part]:not([hidden])')).toHaveLength(1)
    expect(page.querySelector('[data-part]:not([hidden]) select[name="issue"]')).toBeTruthy()
    expect(page.querySelector('[data-preview-empty], [data-page]')).toBeNull()
  })

  it('asks for the place in the magazine (issue, size) before the business details', () => {
    const page = doc(renderToStaticMarkup(wrap('en')))
    const issue = page.querySelector('select[name="issue"]')!
    const size = page.querySelector('input[name="layout"]')!
    const name = page.querySelector('input[name="name"]')!
    const follows = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(follows(issue, size)).toBe(true)
    expect(follows(size, name)).toBe(true)
  })

  it('starts on the issue with Next disabled', () => {
    const page = doc(renderToStaticMarkup(wrap('en')))
    expect(page.querySelector('[data-step]')!.textContent).toBe('Step 1 of 7')
    const next = [...page.querySelectorAll('form button')].find(
      (b) => b.textContent === getMessages('en').magazinePlaces.flow.next,
    )!
    expect(next.hasAttribute('disabled')).toBe(true)
    expect(next.textContent).toBe(getMessages('en').magazinePlaces.flow.next)
  })

  it('has no photo or gallery inputs any more', () => {
    const page = doc(renderToStaticMarkup(wrap('en')))
    expect(page.querySelector('input[type="file"]')).toBeNull()
  })

  it('offers the fourteen magazine kinds, grouped by category', () => {
    const page = doc(renderToStaticMarkup(wrap('en')))
    const options = [...page.querySelectorAll('select[name="kind"] option')]
      .map((o) => o.getAttribute('value'))
      .filter(Boolean)
    expect(options.sort()).toEqual(
      [
        'activities',
        'cafes',
        'festivals',
        'getaways',
        'guided-tours',
        'gyms',
        'historic-sites',
        'hotels',
        'malls',
        'nightlife',
        'pools',
        'restaurants',
        'services',
        'other',
      ].sort(),
    )
    expect(page.querySelectorAll('select[name="kind"] optgroup').length).toBeGreaterThan(1)
    // A section that is its own kind is one choice, not a group of one.
    for (const slug of ['services', 'other']) {
      const option = page.querySelector(`select[name="kind"] option[value="${slug}"]`)!
      expect(option.parentElement?.tagName.toLowerCase()).toBe('select')
    }
    expect(page.querySelector('select[name="kind"] option[value="services"]')!.textContent).toBe(
      'Services',
    )
  })

  it('reserves room for the default +961 prefix and space within the 40 and 20 character limits', () => {
    const page = doc(renderToStaticMarkup(wrap('en')))
    expect(page.querySelector('input[name="ownerPhone"]')!.getAttribute('maxlength')).toBe('35')
    expect(page.querySelector('input[name="publicPhone"]')!.getAttribute('maxlength')).toBe('15')
  })

  it('has no visible string left as a raw key', () => {
    const text = doc(renderToStaticMarkup(wrap('ar'))).body.textContent ?? ''
    expect(text).not.toMatch(/magazinePlaces\.|form\.[a-z]|flow\.[a-z]/)
  })
})

describe('PlaceSubmissionForm, the four steps', () => {
  let container: HTMLDivElement
  let root: Root
  let fetchMock: ReturnType<typeof vi.fn>
  let routes: Record<string, (init?: RequestInit) => Response | Promise<Response>>
  const m = getMessages('en').magazinePlaces

  const TOKEN = 'secret-session-token'
  const UPLOAD_URL = `https://vardenia.test/en/magazine-places/upload#t=${TOKEN}`

  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
  // Numbers 1 to 10 of a block: 1-5 are full pages (pages 1-5), 6-9 the
  // quarters of page 6 and 10 a full page again. Held numbers are not free.
  const numbersReply = (taken: number[] = [], issueId = 1) => {
    const free = (numbers: number[], slotOf: (n: number) => object) =>
      numbers.filter((n) => !taken.includes(n)).map(slotOf)
    const fullPages = free([1, 2, 3, 4, 5, 10], (n) => ({
      number: n,
      page: n <= 5 ? n : 7,
      position: null,
      lastPage: n <= 5 ? n : 7,
    }))
    const quarters = free([6, 7, 8, 9], (n) => ({
      number: n,
      page: 6,
      position: n - 5,
      lastPage: 6,
    }))
    return json({
      ok: true,
      issues: [
        {
          issueId,
          issueTitle: 'All Lebanon',
          from: 1,
          to: 10,
          taken,
          currency: 'USD',
          // Price-table order, not the form's: the form lists them its own way.
          layouts: [
            {
              layout: 'quarter-page',
              price: 200,
              downpaymentAmount: 100,
              slots: quarters,
              free: quarters.length,
            },
            {
              layout: 'full-page',
              price: 1000,
              downpaymentAmount: 500,
              slots: fullPages,
              free: fullPages.length,
            },
          ],
        },
      ],
    })
  }
  // Issue first: issue 1 covers All Lebanon (Keserwan open, Beirut full),
  // issue 2 covers Keserwan alone, by city (Jbeil and Jounieh open, Kaslik full).
  const NUMBERS = '/place-submissions/numbers?issue=1&governorate=keserwan'
  const issuesReply = () =>
    json({
      ok: true,
      issues: [
        { issueId: 1, title: 'Summer', coverage: 'all-lebanon', governorate: null },
        { issueId: 2, title: 'Keserwan', coverage: 'governorate', governorate: 'keserwan' },
      ],
    })
  const placesReply = (issueId: number) =>
    json({
      ok: true,
      places:
        issueId === 1
          ? [
              { governorate: 'keserwan', city: null, free: 10 },
              { governorate: 'beirut', city: null, free: 0 },
            ]
          : [
              { governorate: 'keserwan', city: 'kaslik', free: 0 },
              { governorate: 'keserwan', city: 'jbeil', free: 4 },
              { governorate: 'keserwan', city: 'jounieh', free: 2 },
            ],
    })
  const started = () =>
    json(
      {
        ok: true,
        reference: 'VD-12',
        sessionToken: TOKEN,
        uploadUrl: UPLOAD_URL,
        expiresAt: '2026-11-23T10:30:00.000Z',
      },
      201,
    )
  /** The issue's pages for the preview: page 3 holds full-page slot 4, in Keserwan. */
  const magazineReply = () =>
    json({
      ok: true,
      issue: { id: 1, title: 'All Lebanon' },
      pages: [
        { page: 1, kind: 'editorial', note: null },
        {
          page: 2,
          kind: 'listings',
          layout: 'full-page',
          span: 1,
          slots: [{ number: 3, position: null }],
        },
        {
          page: 3,
          kind: 'listings',
          layout: 'full-page',
          span: 1,
          slots: [{ number: 4, position: null }],
        },
      ],
      regions: [{ governorate: 'keserwan', firstPage: 2, lastPage: 3 }],
      businesses: [],
    })
  const status = (logo: boolean, hero: boolean, live = true) =>
    json({ ok: true, logoReceived: logo, heroReceived: hero, live })
  const TERMS_BODY = {
    ok: true,
    price: 1000,
    currency: 'USD',
    termMonths: 12,
    termsVersion: '2026-11-24',
    downpaymentPercent: 50,
    downpaymentAmount: 500,
    downpaymentDeadlineHours: 168,
    balanceDeadlineDays: 30,
    // Settings "Hold an unfinished form": the idle reset below follows it.
    holdMinutes: 3,
  }
  const termsReply = () => json(TERMS_BODY)

  const q = <T extends Element>(selector: string) => container.querySelector<T>(selector)!
  const nextButton = () => button(m.flow.next)
  const placeRadio = (field: 'governorate' | 'city', slug: string) =>
    q<HTMLInputElement>(`input[name="${field}"][value="${slug}"]`)
  const numberButton = (n: number) => q<HTMLButtonElement>(`button[data-number="${n}"]`)
  const layoutRadio = (layout: string) =>
    q<HTMLInputElement>(`input[name="layout"][value="${layout}"]`)
  const button = (label: string) =>
    [...container.querySelectorAll('button')].find((b) => b.textContent === label)!
  const calls = (url: string) => fetchMock.mock.calls.filter(([u]) => u === url)
  const bodyOf = (call: unknown[]) => JSON.parse((call[1] as RequestInit).body as string)

  const setValue = async (
    el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
    value: string,
  ) => {
    const proto = Object.getPrototypeOf(el)
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    await act(async () => {
      el.dispatchEvent(
        new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
      )
    })
  }
  const click = (el: Element) =>
    act(async () => {
      el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
  const tick = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

  beforeEach(async () => {
    vi.useFakeTimers()
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    turnstile.n = 0
    turnstile.resets = 0
    vi.mocked(QRCode.toDataURL).mockClear()
    routes = {
      '/place-submissions/issues?locale=en': issuesReply,
      '/place-submissions/issues?locale=ar': issuesReply,
      '/place-submissions/issues?issue=1': () => placesReply(1),
      '/place-submissions/issues?issue=2': () => placesReply(2),
      [NUMBERS]: () => numbersReply(),
      '/place-submissions': started,
      '/place-submissions/status': () => status(false, false),
      '/place-submissions/terms': termsReply,
      '/place-submissions/finish': () => json({ ok: true, reference: 'VD-12' }),
      '/place-submissions/magazine?issue=1&locale=en': magazineReply,
      '/place-submissions/magazine?issue=2&locale=en': magazineReply,
    }
    fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const route = routes[url]
      if (!route) throw new Error(`unexpected fetch ${url}`)
      return route(init)
    })
    vi.stubGlobal('fetch', fetchMock)
    Element.prototype.scrollIntoView = vi.fn()
    container = document.createElement('div')
    document.body.append(container)
    root = createRoot(container)
    await act(async () => root.render(wrap('en')))
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  /**
   * The All Lebanon issue, then Keserwan and its city (asked since 18
   * December 2026): the numbers are asked for once the region is chosen.
   */
  async function chooseKeserwan() {
    await setValue(q('select[name="issue"]'), '1')
    await click(placeRadio('governorate', 'keserwan'))
    await setValue(q('select[name="city"]'), 'jbeil')
  }

  async function fillAndPick() {
    await chooseKeserwan()
    await click(nextButton())
    await click(layoutRadio('full-page'))
    await click(nextButton())
    await click(numberButton(4))
    await click(nextButton())
    await setValue(q('input[name="name"]'), 'Le Petit Jardin')
    await setValue(q('select[name="kind"]'), 'restaurants')
    await click(nextButton())
    await click(nextButton())
    await click(q('input[name="payVardenia"][value="whish"]'))
    await click(nextButton())
    await setValue(q('input[name="ownerName"]'), 'Rita Haddad')
    await setValue(q('input[name="ownerEmail"]'), 'rita@example.com')
    await setValue(q('input[name="ownerPhone"]'), '+961 3 000 000')
  }
  const pressNext = () => act(async () => q<HTMLFormElement>('form').requestSubmit())
  async function toStep2() {
    await fillAndPick()
    await pressNext()
  }
  /** Step 2 for an owner who chose to pay Vardenia in cash. */
  async function toStep2Cash() {
    await fillAndPick()
    await click(q('input[name="payVardenia"][value="cash"]'))
    await pressNext()
  }

  async function toStep3() {
    await toStep2()
    routes['/place-submissions/status'] = () => status(true, true)
    await tick(2000)
    await click(button(m.flow.continue))
  }

  describe('step 1: details', () => {
    it('omits the title field until the server supports saving it', () => {
      expect(
        doc(renderToStaticMarkup(wrap('en', true))).querySelector('[name="printTitle"]'),
      ).toBeNull()
    })
    it('keeps the full name and asks for a print title when it cannot carry over', async () => {
      await act(async () => root.render(wrap('en', true, 20)))
      await chooseKeserwan()
      await click(layoutRadio('full-page'))
      await click(numberButton(4))
      await click(nextButton())
      const fullName = 'The Mediterranean Garden Restaurant'
      const name = q<HTMLInputElement>('input[name="name"]')
      const title = q<HTMLInputElement>('input[name="printTitle"]')
      await setValue(name, fullName)
      await click(nextButton())
      expect(title.getAttribute('aria-invalid')).toBe('true')
      await setValue(title, 'بيت البحر')
      expect(q('[data-live-preview] [data-page="3"]').textContent).toContain('بيت البحر')
      expect(name.value).toBe(fullName)
      await setValue(name, 'Bay House')
      expect(title.value).toBe('بيت البحر')
      await setValue(title, '')
      expect(q('[data-live-preview] [data-page="3"]').textContent).toContain('Bay House')
    })
    it('groups tablet sales entry into three steps and previews the selected slot as the name changes', async () => {
      await act(async () => root.render(wrap('en', true)))
      expect(container.querySelector('[name="tagline"]')).toBeNull()
      expect(q('[data-step]').textContent).toBe('Step 1 of 4')
      await chooseKeserwan()
      await click(layoutRadio('full-page'))
      await click(numberButton(4))
      await click(nextButton())
      await setValue(q('input[name="name"]'), 'Le Petit Jardin')
      expect(q('[data-live-preview] [data-page="3"]').textContent).toContain('Le Petit Jardin')
      await click(nextButton())
      expect(q('[data-step]').textContent).toBe('Step 2 of 4')
      await setValue(q('select[name="kind"]'), 'restaurants')
      await click(nextButton())
      expect(q('[data-step]').textContent).toBe('Step 3 of 4')
      await setValue(q('textarea[name="description"]'), 'Seasonal Lebanese cooking.')
      await setValue(q('input[name="publicPhone"]'), '+961 1 000 000')
      await setValue(q('input[name="ownerEmail"]'), 'owner@example.com')
      const listing = q('[data-live-preview] article')
      expect(listing.querySelector('h3')?.textContent).toBe('Le Petit Jardin')
      expect(listing.textContent).toContain('Seasonal Lebanese cooking.')
      expect(listing.textContent).not.toContain('Old Port, Byblos')
      expect(listing.textContent).not.toContain('1 000 000')
      expect(listing.textContent).not.toContain('owner@example.com')
      // The kind's section, as the listing will print (4 December 2026: shown again).
      expect(listing.querySelector('.uppercase')?.textContent).toBe(
        categoryLabel(categoryOfKind('restaurants'), 'en'),
      )
      expect(calls('/place-submissions')).toHaveLength(0)
    })

    it('says how to add another place once the size is cleared on the tablet', async () => {
      await act(async () => root.render(wrap('en', true)))
      await chooseKeserwan()
      await click(layoutRadio('full-page'))
      await click(numberButton(4))
      expect(container.querySelector('[data-add-another]')).toBeNull()
      await click(q<HTMLButtonElement>('button[data-add-place]'))
      // The place is on the list and the size is cleared for the next one.
      expect(container.querySelectorAll('[data-place-row]')).toHaveLength(1)
      expect(q('[data-add-another]').textContent).toBe(m.places.addAnother)
      await click(layoutRadio('quarter-page'))
      expect(container.querySelector('[data-add-another]')).toBeNull()
      expect(q<HTMLButtonElement>('button[data-add-place]')).toBeTruthy()
    })

    it('shows the terms and payment as the fourth mark on the tablet form', async () => {
      await act(async () => root.render(wrap('en', true)))
      const marks = [...container.querySelectorAll('.vd-place-stepper li')]
      expect(marks.map((li) => li.textContent)).toEqual([
        '1Placement',
        '2Listing',
        '3Contact & photos',
        '4Terms & payment',
      ])
      expect(container.querySelector('.vd-place-stepper li:nth-child(4) button')).toHaveProperty(
        'disabled',
        true,
      )
    })

    it('keeps the listing in the form through all seven parts', async () => {
      await fillAndPick()
      expect(q('[data-step]').textContent).toBe('Step 7 of 7')
      // The whole magazine opens in a new tab, on the chosen number; the form
      // itself never loads the issue's pages.
      const see = container.querySelector<HTMLAnchorElement>('a[data-see-magazine]')
      expect(see?.getAttribute('href')).toMatch(/\/magazine-places\/view\?issue=\d+&number=\d+$/)
      expect(see?.getAttribute('target')).toBe('_blank')
      expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/magazine?'))).toBe(false)
    })

    it('lets an owner revisit the business details without losing their place', async () => {
      await fillAndPick()
      await click(q('.vd-place-stepper li:nth-child(4) button'))
      expect(q('[data-step]').textContent).toBe('Step 4 of 7')
      expect(q<HTMLInputElement>('[data-part]:not([hidden]) input[name="name"]').value).toBe(
        'Le Petit Jardin',
      )
      expect(numberButton(4).getAttribute('aria-pressed')).toBe('true')
    })

    it('requires a place, layout and number to advance their respective parts', async () => {
      expect(nextButton().disabled).toBe(true)
      await chooseKeserwan()
      await click(nextButton())
      expect(nextButton().disabled).toBe(true)
      await click(layoutRadio('full-page'))
      await click(nextButton())
      expect(nextButton().disabled).toBe(true)
      expect(container.textContent).toContain(m.flow.nextNeeds)
      await click(numberButton(4))
      expect(nextButton().disabled).toBe(false)
    })

    it('offers the five layouts as plain radios, in the fixed order, none chosen', async () => {
      const radios = [...container.querySelectorAll<HTMLInputElement>('input[name="layout"]')]
      expect(radios.map((r) => r.value)).toEqual([
        'full-spread',
        'full-page',
        'half-page',
        'three-third',
        'quarter-page',
      ])
      expect(radios.some((r) => r.checked)).toBe(false)
      const labels = radios.map((r) => r.closest('label')!.textContent)
      expect(labels).toEqual([
        m.form.layouts['full-spread'],
        m.form.layouts['full-page'],
        m.form.layouts['half-page'],
        m.form.layouts['three-third'],
        m.form.layouts['quarter-page'],
      ])
      // The old A/B/C page design is gone: the issue's own template decides the page.
      expect(container.querySelector('input[name="pageTemplate"]')).toBeNull()
    })

    it('asks for a layout before listing places, then lists only its free slots with its price', async () => {
      await chooseKeserwan()
      expect(container.textContent).toContain(m.numbers.chooseLayout)
      expect(container.querySelector('button[data-number]')).toBeNull()
      await click(layoutRadio('quarter-page'))
      expect(container.textContent).not.toContain(m.numbers.chooseLayout)
      const slots = [...container.querySelectorAll('button[data-number]')]
      expect(slots.map((b) => b.getAttribute('data-number'))).toEqual(['6', '7', '8', '9'])
      expect(slots[0]!.textContent).toBe('Page 6, position 1')
      expect(container.textContent).toContain('$200 per year')
      await click(layoutRadio('full-page'))
      expect(container.textContent).toContain('$1,000 per year')
      expect(numberButton(10).textContent).toBe('Page 7')
    })

    it('locks an unoffered size and keeps the available sizes selectable', async () => {
      await chooseKeserwan()
      await click(layoutRadio('full-spread'))
      expect(layoutRadio('full-spread').disabled).toBe(true)
      expect(layoutRadio('full-spread').checked).toBe(false)
      expect(layoutRadio('full-page').disabled).toBe(false)
      expect(container.querySelector('button[data-number]')).toBeNull()
    })

    it('locks a priced size when its last positions go and unlocks it when they return', async () => {
      await chooseKeserwan()
      await click(layoutRadio('quarter-page'))
      await click(numberButton(6))
      routes[NUMBERS] = () => numbersReply([6, 7, 8, 9])
      await tick(8000)
      expect(layoutRadio('quarter-page').disabled).toBe(true)
      expect(layoutRadio('quarter-page').checked).toBe(false)
      expect(layoutRadio('full-page').disabled).toBe(false)
      expect(container.querySelector('[data-number][aria-pressed="true"]')).toBeNull()
      routes[NUMBERS] = () => numbersReply()
      await tick(8000)
      expect(layoutRadio('quarter-page').disabled).toBe(false)
    })

    it('clears the picked number when the layout changes', async () => {
      await chooseKeserwan()
      await click(layoutRadio('full-page'))
      await click(numberButton(4))
      expect(numberButton(4).getAttribute('aria-pressed')).toBe('true')
      await click(layoutRadio('quarter-page'))
      expect(container.querySelector('button[aria-pressed="true"]')).toBeNull()
      expect(container.querySelector('button[data-number][aria-pressed="true"]')).toBeNull()
      await click(layoutRadio('full-page'))
      expect(numberButton(4).getAttribute('aria-pressed')).toBe('false')
    })

    it('offers nothing from a legacy issue without layouts', async () => {
      routes[NUMBERS] = () =>
        json({
          ok: true,
          issues: [{ issueId: 1, issueTitle: 'Old', from: 1, to: 10, taken: [], layouts: [] }],
        })
      await chooseKeserwan()
      await click(layoutRadio('full-page'))
      expect(container.querySelector('button[data-number]')).toBeNull()
      expect(
        [...container.querySelectorAll<HTMLInputElement>('input[name="layout"]')].every(
          (radio) => radio.disabled && !radio.checked,
        ),
      ).toBe(true)
    })

    it('shows field errors next to their inputs without posting', async () => {
      await chooseKeserwan()
      await click(layoutRadio('full-page'))
      await click(numberButton(4))
      await pressNext()
      expect(calls('/place-submissions').length).toBe(0)
      const name = q<HTMLInputElement>('input[name="name"]')
      expect(name.getAttribute('aria-invalid')).toBe('true')
      const describedBy = name.getAttribute('aria-describedby')!
      expect(container.querySelector(`[id="${describedBy.split(' ').pop()}"]`)!.textContent).toBe(
        m.errors.required,
      )
    })

    it('asks for the issue first, then its place, and fetches no numbers before', async () => {
      expect(calls('/place-submissions/issues?locale=en').length).toBe(1)
      const issue = q<HTMLSelectElement>('select[name="issue"]')
      expect(issue.required).toBe(true)
      expect([...issue.options].map((o) => o.textContent)).toEqual([
        m.form.chooseIssue,
        `Summer · ${m.form.allLebanon}`,
        'Keserwan · Keserwan',
      ])
      // No place select and no number request until an issue is chosen.
      expect(container.querySelector('input[name="governorate"]')).toBeNull()
      expect(container.querySelector('input[name="city"]')).toBeNull()
      expect(container.textContent).toContain(m.numbers.chooseIssue)
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/numbers'))).toBe(false)
    })

    it('says so when no issue is open', async () => {
      routes['/place-submissions/issues?locale=en'] = () => json({ ok: true, issues: [] })
      await act(async () => root.render(<div />))
      await act(async () => root.render(wrap('en')))
      expect(container.textContent).toContain(m.form.noIssues)
      expect(q<HTMLSelectElement>('select[name="issue"]').disabled).toBe(true)
    })

    it('lets the owner retry when the issues cannot be loaded', async () => {
      routes['/place-submissions/issues?locale=en'] = () => new Response('x', { status: 500 })
      await act(async () => root.render(<div />))
      await act(async () => root.render(wrap('en')))
      expect(container.textContent).toContain(m.form.issuesError)
      routes['/place-submissions/issues?locale=en'] = issuesReply
      await click(button(m.numbers.retry))
      expect([...q<HTMLSelectElement>('select[name="issue"]').options]).toHaveLength(3)
    })

    describe('an All Lebanon issue', () => {
      it('shows all regions and only enables those with space', async () => {
        await setValue(q('select[name="issue"]'), '1')
        const open = placeRadio('governorate', 'keserwan')
        expect(open.required).toBe(true)
        expect(open.disabled).toBe(false)
        const full = placeRadio('governorate', 'beirut')
        expect(full.disabled).toBe(true)
        expect(full.closest('label')!.textContent).toContain(m.form.placeFullShort)
        const unavailable = container.querySelectorAll<HTMLInputElement>(
          'input[name="governorate"]:disabled',
        )
        expect(
          [...unavailable].some((r) =>
            r.closest('label')?.textContent?.includes(m.form.placeNotOpen),
          ),
        ).toBe(true)
        expect(container.querySelector('input[name="city"]')).toBeNull()
        expect(container.textContent).toContain(m.numbers.chooseRegion)
        expect(calls(NUMBERS).length).toBe(0)
        await click(open)
        expect(calls(NUMBERS).length).toBe(1)
      })

      it('puts "required" on the governorate when it is left unchosen', async () => {
        await setValue(q('select[name="issue"]'), '1')
        await pressNext()
        // Next stays disabled without a number; the check runs on submit anyway.
        const governorate = placeRadio('governorate', 'keserwan')
        expect(governorate.getAttribute('aria-invalid')).toBe('true')
        expect(calls('/place-submissions').length).toBe(0)
      })
    })

    describe('an issue for one governorate', () => {
      const cityUrl = (city: string) => `/place-submissions/numbers?issue=2&city=${city}`
      beforeEach(() => {
        routes[cityUrl('jbeil')] = () => numbersReply([], 2)
        routes[cityUrl('jounieh')] = () => numbersReply([], 2)
      })

      it('fixes the governorate, offers only the cities with a block, a full one disabled', async () => {
        await setValue(q('select[name="issue"]'), '2')
        expect(container.querySelector('input[name="governorate"]')).toBeNull()
        expect(container.textContent).toContain('This issue covers Keserwan.')
        const choices = [...container.querySelectorAll<HTMLInputElement>('input[name="city"]')]
        expect(choices.map((r) => r.value)).toEqual(['kaslik', 'jbeil', 'jounieh'])
        expect(choices.every((r) => r.required)).toBe(true)
        expect(choices[0]!.disabled).toBe(true)
        expect(choices[0]!.closest('label')!.textContent).toContain(m.form.placeFullShort)
        expect(choices[1]!.closest('label')!.textContent).toBe('Jbeil')
        expect(container.textContent).toContain(m.numbers.chooseCity)
        expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/numbers'))).toBe(false)
        await click(choices[1]!)
        expect(calls(cityUrl('jbeil')).length).toBe(1)
        await click(layoutRadio('full-page'))
        expect(numberButton(4).disabled).toBe(false)
      })

      it('names the cities in Arabic on the Arabic form', async () => {
        await act(async () => root.render(wrap('ar')))
        await setValue(q('select[name="issue"]'), '2')
        expect(placeRadio('city', 'jounieh').closest('label')!.textContent).toBe('جونية')
      })

      it("asks for the new city's numbers and clears the number and layout when the city changes", async () => {
        await setValue(q('select[name="issue"]'), '2')
        await click(placeRadio('city', 'jbeil'))
        await click(layoutRadio('full-page'))
        await click(numberButton(4))
        expect(numberButton(4).getAttribute('aria-pressed')).toBe('true')
        await click(placeRadio('city', 'jounieh'))
        expect(calls(cityUrl('jounieh')).length).toBe(1)
        expect(container.querySelector('button[aria-pressed="true"]')).toBeNull()
        expect(layoutRadio('full-page').checked).toBe(false)
        expect(container.querySelector('button[data-number][aria-pressed="true"]')).toBeNull()
      })

      it('posts the issue, its governorate and the city', async () => {
        await setValue(q('input[name="name"]'), 'Le Petit Jardin')
        await setValue(q('select[name="kind"]'), 'restaurants')
        await setValue(q('select[name="issue"]'), '2')
        await click(placeRadio('city', 'jbeil'))
        await setValue(q('input[name="ownerName"]'), 'Rita Haddad')
        await setValue(q('input[name="ownerEmail"]'), 'rita@example.com')
        await setValue(q('input[name="ownerPhone"]'), '+961 3 000 000')
        await click(q('input[name="payVardenia"][value="whish"]'))
        await click(layoutRadio('full-page'))
        await click(numberButton(4))
        await pressNext()
        const [call] = calls('/place-submissions')
        expect(bodyOf(call!).data).toMatchObject({
          issue: 2,
          listingNumber: 4,
          governorate: 'keserwan',
          city: 'jbeil',
        })
        expect(q('[data-step]').textContent).toBe('Step 2 of 4')
      })
    })

    it('clears the number and the layout when the issue or the governorate changes', async () => {
      await chooseKeserwan()
      await click(layoutRadio('full-page'))
      await click(numberButton(4))
      expect(numberButton(4).getAttribute('aria-pressed')).toBe('true')
      await setValue(q('select[name="issue"]'), '2')
      expect(layoutRadio('full-page').checked).toBe(false)
      expect(container.querySelector('button[data-number][aria-pressed="true"]')).toBeNull()
      expect(container.querySelector('input[name="governorate"]')).toBeNull()
      // Back to All Lebanon: the governorate is asked again.
      await setValue(q('select[name="issue"]'), '1')
      expect(container.querySelector('input[name="governorate"]:checked')).toBeNull()
    })

    it('keeps the region selected when navigating back from the owner details', async () => {
      await fillAndPick()
      await click(q('.vd-place-stepper li:first-child button'))
      expect(placeRadio('governorate', 'keserwan').checked).toBe(true)
    })

    it('puts a server field error on the right input', async () => {
      await fillAndPick()
      routes['/place-submissions'] = () => json({ ok: false, errors: { name: 'required' } }, 400)
      await pressNext()
      expect(q('input[name="name"]').getAttribute('aria-invalid')).toBe('true')
      expect(container.textContent).toContain(m.errors.check)
      expect(q('[data-step]').textContent).toBe('Step 4 of 7')
    })

    /** Each location is picked on Google Maps from the dashboard (21 December 2026). */
    it('asks no street address in Where it is, and says where to pick the place', async () => {
      await chooseKeserwan()
      await click(nextButton())
      await click(layoutRadio('full-page'))
      await click(nextButton())
      await click(numberButton(4))
      await click(nextButton())
      await setValue(q('input[name="name"]'), 'Le Petit Jardin')
      await setValue(q('select[name="kind"]'), 'restaurants')
      await click(nextButton())
      expect(q('[data-step]').textContent).toBe('Step 5 of 7')
      expect(container.querySelector('input[name="address"]')).toBeNull()
      expect(container.querySelector('input[autocomplete="street-address"]')).toBeNull()
      expect(container.textContent).toContain(m.branches.addressHint)
      expect(q('[data-locations-summary]').textContent).toContain('Le Petit Jardin')
      // Under its brand, as the branch of its city.
      expect(q('[data-locations-summary]').textContent).toContain(
        'listed under the Le Petit Jardin brand.Jbeil branch',
      )
      // A town typed in the name is the branch's, not the brand's.
      await setValue(q('input[name="name"]'), 'Le Petit Jardin Jbeil')
      expect(q('[data-locations-summary]').textContent).toContain('the Le Petit Jardin brand.')
      // One page: its magazine place is shown beside the website page.
      const magazine = q('[data-magazine-summary]').textContent
      expect(magazine).toContain(m.branches.magazineTitle)
      expect(magazine).toContain('Jbeil')
      expect(magazine).toContain('Keserwan')
      expect(magazine).toContain('4')
    })

    it('drops the picked number by itself when another owner takes it while this one is choosing', async () => {
      await fillAndPick()
      expect(numberButton(4).getAttribute('aria-pressed')).toBe('true')
      routes[NUMBERS] = () => numbersReply([4])
      await tick(9000)
      expect(container.querySelector('button[data-number="4"]')).toBeNull()
      expect(numberButton(5).disabled).toBe(false)
      expect(container.textContent).toContain(m.numbers.justTaken)
      expect(nextButton().disabled).toBe(true)
      expect(q<HTMLInputElement>('input[name="name"]').value).toBe('Le Petit Jardin')
    })

    it('keeps the pick when the refresh still shows it free', async () => {
      await fillAndPick()
      await tick(9000)
      expect(numberButton(4).getAttribute('aria-pressed')).toBe('true')
      expect(container.textContent).not.toContain(m.numbers.justTaken)
    })

    it('on a 409 clears the number, reloads the picker and says so, keeping the input', async () => {
      await fillAndPick()
      routes['/place-submissions'] = () =>
        json({ ok: false, code: 'number-unavailable', message: 'x' }, 409)
      routes[NUMBERS] = () => numbersReply([4])
      const placesAsked = calls('/place-submissions/issues?issue=1').length
      await pressNext()
      // The free counts of the places are asked again too.
      expect(calls('/place-submissions/issues?issue=1').length).toBe(placesAsked + 1)
      expect(container.textContent).toContain(m.numbers.justTaken)
      // Only free slots are listed: number 4 is gone, its neighbours stay.
      expect(container.querySelector('button[data-number="4"]')).toBeNull()
      expect(numberButton(5).disabled).toBe(false)
      expect(container.querySelector('button[aria-pressed="true"]')).toBeNull()
      expect(q<HTMLInputElement>('input[name="name"]').value).toBe('Le Petit Jardin')
      expect(nextButton().disabled).toBe(true)
    })

    it('drops the chosen governorate when the reloaded places say it is now full', async () => {
      await fillAndPick()
      routes['/place-submissions'] = () => json({ ok: false, code: 'no-range', message: 'x' }, 409)
      routes['/place-submissions/issues?issue=1'] = () =>
        json({
          ok: true,
          places: [
            { governorate: 'keserwan', city: null, free: 0 },
            { governorate: 'beirut', city: null, free: 3 },
          ],
        })
      await pressNext()
      expect(container.querySelector('input[name="governorate"]:checked')).toBeNull()
      expect(placeRadio('governorate', 'keserwan').disabled).toBe(true)
      expect(layoutRadio('full-page').checked).toBe(false)
      expect(container.querySelector('button[data-number]')).toBeNull()
      expect(nextButton().disabled).toBe(true)
      expect(q<HTMLInputElement>('input[name="name"]').value).toBe('Le Petit Jardin')
    })

    it('drops the chosen city when the reloaded places no longer list it', async () => {
      routes['/place-submissions/numbers?issue=2&city=jbeil'] = () => numbersReply([], 2)
      await setValue(q('select[name="issue"]'), '2')
      await click(placeRadio('city', 'jbeil'))
      await click(layoutRadio('full-page'))
      await click(numberButton(4))
      routes['/place-submissions'] = () =>
        json({ ok: false, code: 'number-unavailable', message: 'x' }, 409)
      routes['/place-submissions/issues?issue=2'] = () =>
        json({ ok: true, places: [{ governorate: 'keserwan', city: 'jounieh', free: 2 }] })
      await setValue(q('input[name="name"]'), 'Le Petit Jardin')
      await setValue(q('select[name="kind"]'), 'restaurants')
      await setValue(q('input[name="ownerName"]'), 'Rita Haddad')
      await setValue(q('input[name="ownerEmail"]'), 'rita@example.com')
      await setValue(q('input[name="ownerPhone"]'), '+961 3 000 000')
      await click(q('input[name="payVardenia"][value="whish"]'))
      await pressNext()
      expect(container.querySelector('input[name="city"]:checked')).toBeNull()
      expect(container.textContent).toContain(m.numbers.chooseCity)
      expect(nextButton().disabled).toBe(true)
    })

    it('keeps the chosen governorate when the reloaded places still have room', async () => {
      await fillAndPick()
      routes['/place-submissions'] = () =>
        json({ ok: false, code: 'number-unavailable', message: 'x' }, 409)
      await pressNext()
      expect(placeRadio('governorate', 'keserwan').checked).toBe(true)
      expect(layoutRadio('full-page').checked).toBe(true)
    })

    it('says when there are too many attempts', async () => {
      await fillAndPick()
      routes['/place-submissions'] = () => new Response('Too many requests', { status: 429 })
      await pressNext()
      expect(container.textContent).toContain(m.errors.rateLimited)
      expect(container.textContent).not.toContain('Too many requests')
    })

    it('has its own message when too many forms are already open', async () => {
      await fillAndPick()
      routes['/place-submissions'] = () =>
        json({ ok: false, code: 'too-many-open', message: 'x' }, 429)
      await pressNext()
      expect(container.textContent).toContain(m.flow.tooManyOpen)
      expect(container.textContent).not.toContain(m.errors.rateLimited)
    })

    it('says so when the bot check fails', async () => {
      await fillAndPick()
      routes['/place-submissions'] = () => json({ ok: false, code: 'failed', message: 'x' }, 403)
      await pressNext()
      expect(container.textContent).toContain(m.errors.botCheck)
    })

    it('restores typed copy when unchecked and submits only the editorial request when checked', async () => {
      await fillAndPick()
      const field = () => q<HTMLTextAreaElement>('textarea[name="description"]')
      const checkbox = q<HTMLInputElement>('input[name="requestDescription"]')
      await setValue(field(), 'A draft to keep.')
      await click(checkbox)
      expect(container.querySelector('textarea[name="description"]')).toBeNull()
      await click(checkbox)
      expect(field().value).toBe('A draft to keep.')
      await click(checkbox)
      await pressNext()
      const [call] = calls('/place-submissions')
      expect(bodyOf(call!).data).toMatchObject({ requestDescription: true })
      expect(bodyOf(call!).data).not.toHaveProperty('description')
    })

    it('posts the typed description', async () => {
      await fillAndPick()
      await setValue(q('textarea[name="description"]'), 'Seasonal Lebanese cooking.')
      await pressNext()
      const [call] = calls('/place-submissions')
      expect(bodyOf(call!).data).toMatchObject({ description: 'Seasonal Lebanese cooking.' })
    })

    it('posts the fields as JSON with the first Turnstile token and no photos', async () => {
      await fillAndPick()
      await pressNext()
      const [call] = calls('/place-submissions')
      const body = bodyOf(call!)
      expect(body.data).toMatchObject({
        issue: 1,
        listingNumber: 4,
        locale: 'en',
        layout: 'full-page',
        kind: 'restaurants',
        governorate: 'keserwan',
      })
      // An All Lebanon listing names its city too (18 December 2026); no page design is sent.
      expect(body.data).toMatchObject({ city: 'jbeil' })
      expect(body.data).not.toHaveProperty('pageTemplate')
      expect(body.data).not.toHaveProperty('price')
      expect(body.turnstileToken).toBe('ts-1')
      expect(JSON.stringify(body)).not.toMatch(/hero|logo|gallery/)
    })
  })

  describe('step 1: more than one place', () => {
    const addButton = () => q<HTMLButtonElement>('button[data-add-place]')
    const rows = () => [...container.querySelectorAll('[data-place-row]')]

    /** Fills the business, then adds full page 4 and quarter 7 of Keserwan. */
    async function addTwo() {
      await fillAndPick()
      await setValue(q('textarea[name="description"]'), 'Our harbour terrace')
      await click(addButton())
      await click(layoutRadio('quarter-page'))
      await click(numberButton(7))
      await setValue(q('textarea[name="description"]'), 'Our rooftop')
      await click(addButton())
    }

    /** Two pages in two cities, or in one (21 December 2026). */
    async function addInCities(second: string) {
      await fillAndPick()
      await setValue(q('textarea[name="description"]'), 'Our harbour terrace')
      await click(addButton())
      await setValue(q('select[name="city"]'), second)
      await click(layoutRadio('quarter-page'))
      await click(numberButton(7))
      await setValue(q('textarea[name="description"]'), 'Our rooftop')
      await click(addButton())
    }
    const page = (n: number) => q(`[data-branch-page="${n}"]`)
    const preview = () => q('[data-locations-summary]').textContent ?? ''

    it('makes a page in another city another branch without asking', async () => {
      await addInCities('jounieh')
      expect(page(1).textContent).toContain('Jbeil')
      expect(page(2).textContent).toContain('Jounieh')
      expect(page(2).querySelector('input[type="radio"]')).toBeNull()
      expect(page(2).textContent).toContain(m.branches.autoNew)
      expect(preview()).toContain('Jbeil branch')
      expect(preview()).toContain('Jounieh branch')
      await pressNext()
      const { data } = bodyOf(calls('/place-submissions')[0]!)
      expect(data.morePlaces[0]).toMatchObject({ newBranch: true })
    })

    it('lets the owner say a page in another city is the same branch', async () => {
      await addInCities('jounieh')
      const link = [...page(2).querySelectorAll('button')].find(
        (b) => b.textContent === m.branches.sameLink,
      )!
      await click(link)
      const radios = page(2).querySelectorAll<HTMLInputElement>('input[type="radio"]')
      expect(radios).toHaveLength(2)
      expect(radios[0]!.checked).toBe(true)
      expect(preview()).not.toContain('Jounieh')
      await pressNext()
      const { data } = bodyOf(calls('/place-submissions')[0]!)
      expect(data.morePlaces[0]).not.toHaveProperty('newBranch')
    })

    it('asks only when two pages are in the same city, the same branch by default', async () => {
      await addInCities('jbeil')
      const legend = page(2).querySelector('legend')!.textContent
      expect(legend).toContain('Jbeil')
      expect(legend).toContain('Le Petit Jardin')
      const [same, other] = page(2).querySelectorAll<HTMLInputElement>('input[type="radio"]')
      expect(same!.checked).toBe(true)
      expect(preview()).toContain(m.branches.previewOne)
      await click(other!)
      expect(preview()).toContain(m.branches.previewOwn)
      await pressNext()
      const { data } = bodyOf(calls('/place-submissions')[0]!)
      expect(data.morePlaces[0]).toMatchObject({ newBranch: true })
    })

    it('preserves text on downsizing, blocks the next step and recovers on correction', async () => {
      await chooseKeserwan()
      await click(nextButton())
      await click(layoutRadio('full-page'))
      await click(nextButton())
      await click(numberButton(4))
      const text = q<HTMLTextAreaElement>('textarea[name="description"]')
      expect(text.maxLength).toBe(300)
      const draft = 'A'.repeat(200)
      await setValue(text, draft)
      await click(layoutRadio('quarter-page'))
      await click(numberButton(7))
      expect(text.value).toBe(draft)
      expect(text.maxLength).toBe(80)
      expect(text.getAttribute('aria-invalid')).toBe('true')
      expect(addButton().disabled).toBe(true)
      expect(nextButton().disabled).toBe(true)
      await setValue(text, 'B'.repeat(80))
      expect(text.getAttribute('aria-invalid')).toBe('false')
      expect(addButton().disabled).toBe(false)
      expect(nextButton().disabled).toBe(false)
    })

    it('keeps the entire paste for editing instead of silently clipping it', async () => {
      await chooseKeserwan()
      await click(nextButton())
      await click(layoutRadio('quarter-page'))
      await click(nextButton())
      await click(numberButton(7))
      const field = q<HTMLTextAreaElement>('textarea[name="description"]')
      await setValue(field, 'Before replace after')
      field.setSelectionRange(7, 14)
      const paste = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), {
        clipboardData: { getData: () => 'ب'.repeat(90) },
      })
      await act(async () => {
        field.dispatchEvent(paste)
      })
      expect(paste.defaultPrevented).toBe(true)
      expect(field.value).toBe('Before ' + 'ب'.repeat(90) + ' after')
      expect(nextButton().disabled).toBe(true)
      expect(container.textContent?.match(/Shorten your description/g)).toHaveLength(1)
    })

    it('checks copied descriptions against the new placement without changing the first', async () => {
      await fillAndPick()
      const draft = 'A'.repeat(105)
      await setValue(q('textarea[name="description"]'), draft)
      await click(addButton())
      await click(layoutRadio('quarter-page'))
      await click(numberButton(7))
      await click(q('button[data-same-as-first]'))
      expect(q<HTMLTextAreaElement>('textarea[name="description"]').value).toBe(draft)
      expect(addButton().disabled).toBe(true)
      await click(q('input[name="requestDescription"]'))
      expect(addButton().disabled).toBe(false)
      await click(addButton())
      await pressNext()
      const { data } = bodyOf(calls('/place-submissions')[0]!)
      expect(data.description).toBe(draft)
      expect(data.morePlaces[0]).not.toHaveProperty('description')
    })

    it('keeps Add this place disabled until a place is complete', async () => {
      expect(addButton().disabled).toBe(true)
      await fillAndPick()
      expect(addButton().disabled).toBe(false)
    })

    it('adds two places to the list, each with its text and price, and the total', async () => {
      await addTwo()
      expect(rows()).toHaveLength(2)
      expect(rows()[0]!.textContent).toContain('No. 4')
      expect(rows()[0]!.textContent).toContain('Our harbour terrace')
      expect(rows()[1]!.textContent).toContain('No. 7')
      expect(rows()[1]!.textContent).toContain('Our rooftop')
      expect(q('[data-places-total]').textContent).toContain('$1,200')
      // The size, number and text are cleared for the next place; the issue stays.
      expect(q<HTMLSelectElement>('select[name="issue"]').value).toBe('1')
      expect(container.querySelector('input[name="layout"]:checked')).toBeNull()
      expect(q<HTMLTextAreaElement>('textarea[name="description"]').value).toBe('')
      expect(q<HTMLButtonElement>('button[type="submit"]').disabled).toBe(false)
    })

    it('no longer offers a number already chosen', async () => {
      await addTwo()
      await click(layoutRadio('full-page'))
      expect(container.querySelector('button[data-number="4"]')).toBeNull()
      expect(numberButton(5).disabled).toBe(false)
    })

    it('keeps an editorial request specific to the placement that needs it', async () => {
      await fillAndPick()
      await setValue(q('textarea[name="description"]'), 'Our harbour terrace')
      await click(addButton())
      await click(layoutRadio('quarter-page'))
      await click(numberButton(7))
      await click(q('input[name="requestDescription"]'))
      await click(addButton())
      await pressNext()
      const { data } = bodyOf(calls('/place-submissions')[0]!)
      expect(data.description).toBe('Our harbour terrace')
      expect(data.morePlaces[0]).toMatchObject({ listingNumber: 7, requestDescription: true })
      expect(data.morePlaces[0]).not.toHaveProperty('description')
    })

    it('copies the first place text on request', async () => {
      await addTwo()
      await click(q('button[data-same-as-first]'))
      expect(q<HTMLTextAreaElement>('textarea[name="description"]').value).toBe(
        'Our harbour terrace',
      )
    })

    it('removes one place and gives its number back to the picker', async () => {
      await addTwo()
      await click(rows()[0]!.querySelector('button')!)
      expect(rows()).toHaveLength(1)
      expect(rows()[0]!.textContent).toContain('No. 7')
      await click(layoutRadio('full-page'))
      expect(numberButton(4).disabled).toBe(false)
    })

    it('sends the first place in the top-level fields and the others in morePlaces', async () => {
      await addTwo()
      await pressNext()
      const body = bodyOf(calls('/place-submissions')[0]!)
      expect(body.data).toMatchObject({
        issue: 1,
        listingNumber: 4,
        layout: 'full-page',
        description: 'Our harbour terrace',
        morePlaces: [
          {
            issue: 1,
            governorate: 'keserwan',
            layout: 'quarter-page',
            listingNumber: 7,
            description: 'Our rooftop',
          },
        ],
      })
      expect(q('[data-step]').textContent).toBe('Step 2 of 4')
    })

    it('on a refusal of the second place takes it off the list and says which', async () => {
      await addTwo()
      routes['/place-submissions'] = () =>
        json({ ok: false, code: 'number-unavailable', message: 'x', place: 1 }, 409)
      await pressNext()
      expect(rows()).toHaveLength(1)
      expect(rows()[0]!.textContent).toContain('No. 4')
      expect(container.textContent).toContain(m.places.refused.replace('{n}', '2'))
      expect(q('[data-step]').textContent).toBe('Step 3 of 7')
    })
  })

  describe('step 2: phone upload', () => {
    it('moves to step 2 and draws a QR code of the upload link', async () => {
      await toStep2()
      expect(q('[data-step]').textContent).toBe('Step 2 of 4')
      expect(QRCode.toDataURL).toHaveBeenCalledWith(UPLOAD_URL, expect.anything())
      const img = q<HTMLImageElement>('img')
      expect(img.getAttribute('src')).toBe('data:image/png;base64,QRQR')
      expect(img.getAttribute('alt')).toBe(m.flow.qrAlt)
      expect(container.textContent).toContain(m.flow.qrInstruction)
    })

    it('shows the link as text only inside the collapsed "Can\'t scan?" block', async () => {
      await toStep2()
      const details = q<HTMLDetailsElement>('details')
      expect(container.querySelector('img')?.closest('details')).toBeNull()
      expect(details.open).toBe(false)
      expect(details.querySelector('summary')!.textContent).toBe(m.flow.cantScan)
      expect(details.textContent).toContain(UPLOAD_URL)
      const outside = (container.textContent ?? '').replace(details.textContent ?? '', '')
      expect(outside).not.toContain(TOKEN)
    })

    it('keeps the token out of storage, the address bar, history and the console', async () => {
      const setItem = vi.spyOn(Storage.prototype, 'setItem')
      const push = vi.spyOn(history, 'pushState')
      const replace = vi.spyOn(history, 'replaceState')
      const log = vi.spyOn(console, 'log')
      const warn = vi.spyOn(console, 'warn')
      const error = vi.spyOn(console, 'error')
      const before = location.href
      await toStep2()
      await tick(4000)
      expect(setItem).not.toHaveBeenCalled()
      expect(push).not.toHaveBeenCalled()
      expect(replace).not.toHaveBeenCalled()
      expect(location.href).toBe(before)
      expect(location.href).not.toContain(TOKEN)
      for (const spy of [log, warn, error]) expect(spy).not.toHaveBeenCalled()
      for (const store of [localStorage, sessionStorage]) {
        expect(JSON.stringify({ ...store })).not.toContain(TOKEN)
      }
    })

    it('polls the status every 2 seconds with the token in the body, not the URL', async () => {
      await toStep2()
      expect(calls('/place-submissions/status').length).toBe(1)
      await tick(2000)
      expect(calls('/place-submissions/status').length).toBe(2)
      await tick(2000)
      expect(calls('/place-submissions/status').length).toBe(3)
      const [call] = calls('/place-submissions/status')
      expect(bodyOf(call!)).toEqual({ sessionToken: TOKEN })
      expect(String(call![0])).not.toContain(TOKEN)
    })

    it("lets the owner go on without photos (I'll add photos later), the note saying what comes next", async () => {
      await toStep2()
      expect(button(m.flow.continue).disabled).toBe(true)
      const later = q<HTMLInputElement>('input[name="photosLater"]')
      expect(later.checked).toBe(false)
      expect(later.getAttribute('aria-describedby')).toBe('place-photos-later-note')
      expect(q('#place-photos-later-note').textContent).toBe(m.flow.photosLaterNote)
      expect(m.flow.photosLaterNote).toMatch(/14 days/)
      expect(m.flow.photosLaterNote).toMatch(/new link, or our team will call you/)
      await click(later)
      expect(button(m.flow.continue).disabled).toBe(false)
      await click(button(m.flow.continue))
      expect(q('[data-step]').textContent).toBe('Step 3 of 4')
      await click(q('input[name="acceptTerms"]'))
      await click(button(m.flow.submit))
      const sent = calls('/place-submissions/finish')
      expect(bodyOf(sent[sent.length - 1]!)).toMatchObject({ photosLater: true })
    })

    it('offers no "later" once both photos are in', async () => {
      await toStep2()
      routes['/place-submissions/status'] = () => status(true, true)
      await tick(2000)
      expect(container.querySelector('input[name="photosLater"]')).toBeNull()
      expect(button(m.flow.continue).disabled).toBe(false)
    })

    it('ticks each row when its photo arrives and enables Continue only when both are in', async () => {
      await toStep2()
      const row = (slot: string) => q(`[data-slot="${slot}"]`)
      expect(button(m.flow.continue).disabled).toBe(true)
      expect(row('logo').getAttribute('data-received')).toBe('false')

      routes['/place-submissions/status'] = () => status(true, false)
      await tick(2000)
      expect(row('logo').getAttribute('data-received')).toBe('true')
      expect(row('logo').textContent).toContain(m.flow.received)
      expect(row('hero').getAttribute('data-received')).toBe('false')
      expect(button(m.flow.continue).disabled).toBe(true)

      routes['/place-submissions/status'] = () => status(true, true)
      await tick(2000)
      expect(button(m.flow.continue).disabled).toBe(false)
    })

    it('backs off while the poll fails and recovers', async () => {
      await toStep2()
      routes['/place-submissions/status'] = () => new Response('oops', { status: 500 })
      await tick(2000) // fails, next try in 4s
      const afterFirst = calls('/place-submissions/status').length
      await tick(2000)
      expect(calls('/place-submissions/status').length).toBe(afterFirst)
      await tick(2000)
      expect(calls('/place-submissions/status').length).toBe(afterFirst + 1)
    })

    it('stops polling when the step is left', async () => {
      await toStep3()
      const n = calls('/place-submissions/status').length
      await tick(10000)
      expect(calls('/place-submissions/status').length).toBe(n)
    })

    it('stops polling when unmounted', async () => {
      await toStep2()
      const n = calls('/place-submissions/status').length
      act(() => root.unmount())
      await tick(10000)
      expect(calls('/place-submissions/status').length).toBe(n)
      root = createRoot(container)
    })

    it('does not poll while the tab is hidden, and polls again at once when it is back', async () => {
      await toStep2()
      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      await tick(2000) // the pending tick fires, sees a hidden tab and waits
      const n = calls('/place-submissions/status').length
      await tick(10000)
      expect(calls('/place-submissions/status').length).toBe(n)
      Object.defineProperty(document, 'hidden', { configurable: true, value: false })
      await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
      expect(calls('/place-submissions/status').length).toBe(n + 1)
    })

    it('does not start a second poll chain when the tab becomes visible mid-request', async () => {
      await fillAndPick()
      let release!: (r: Response) => void
      routes['/place-submissions/status'] = () => new Promise<Response>((r) => (release = r))
      await pressNext()
      expect(calls('/place-submissions/status').length).toBe(1)
      await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
      expect(calls('/place-submissions/status').length).toBe(1)
      routes['/place-submissions/status'] = () => status(false, false)
      await act(async () => release(status(false, false)))
      await tick(2000)
      expect(calls('/place-submissions/status').length).toBe(2)
    })

    it('says the session expired on a 404 and Start again clears everything', async () => {
      await toStep2()
      routes['/place-submissions/status'] = () => json({ ok: false }, 404)
      await tick(2000)
      expect(container.textContent).toContain(m.flow.expired)
      expect(container.textContent).not.toContain(TOKEN)
      await click(button(m.flow.startAgain))
      expect(q('[data-step]').textContent).toBe('Step 1 of 7')
      expect(q<HTMLInputElement>('input[name="name"]').value).toBe('')
      expect(q<HTMLInputElement>('input[name="ownerEmail"]').value).toBe('')
      expect(nextButton().disabled).toBe(true)
    })

    it('says the session expired when the status says it is no longer live', async () => {
      await toStep2()
      routes['/place-submissions/status'] = () => status(true, true, false)
      await tick(2000)
      expect(container.textContent).toContain(m.flow.expired)
      expect(button(m.flow.continue)).toBeUndefined()
    })

    it('can send each photo from this computer instead, with the in-memory token', async () => {
      await toStep2()
      routes['/place-uploads'] = () => json({ ok: true, logoReceived: true, heroReceived: false })
      fetchMock.mockClear()
      const input = q<HTMLInputElement>('input[name="computer-logo"]')
      Object.defineProperty(input, 'files', {
        configurable: true,
        value: [new File(['x'], 'logo.png', { type: 'image/png' })],
      })
      await act(async () => void input.dispatchEvent(new Event('change', { bubbles: true })))
      const [call] = calls('/place-uploads')
      const form = (call![1] as RequestInit).body as FormData
      expect(form.get('sessionToken')).toBe(TOKEN)
      expect(form.get('slot')).toBe('logo')
      expect((form.get('photo') as File).name).toBe('logo.png')
      expect(q('[data-slot="logo"]').getAttribute('data-received')).toBe('true')
    })

    it('refuses a computer photo that is not JPEG, PNG or WebP without sending it', async () => {
      await toStep2()
      fetchMock.mockClear()
      const input = q<HTMLInputElement>('input[name="computer-hero"]')
      Object.defineProperty(input, 'files', {
        configurable: true,
        value: [new File(['x'], 'a.gif', { type: 'image/gif' })],
      })
      await act(async () => void input.dispatchEvent(new Event('change', { bubbles: true })))
      expect(container.textContent).toContain(m.errors.photoType)
      expect(calls('/place-uploads').length).toBe(0)
    })
  })

  describe('step 3: price and terms', () => {
    it('shows the price, what it includes, the one-year term and the two-stage payment', async () => {
      await toStep3()
      expect(q('[data-step]').textContent).toBe('Step 3 of 4')
      expect(q('[data-price]').textContent).toBe('$1,000 per year')
      for (const key of ['includeMagazine', 'includeListing', 'includeQr']) {
        expect(container.textContent).toContain(m.flow[key as 'includeQr'])
      }
      // The website is free for the first year, with its own price later; no amount shown.
      expect(container.textContent).toContain(
        'A listing on the Vardenia website, free for the first year',
      )
      expect(q('[data-website-note]').textContent).toBe(
        m.flow.websiteFreeTitle + m.flow.websiteNote,
      )
      expect(q('[data-website-note]').textContent).not.toMatch(/\$|USD|\d/)
      expect(container.textContent).toContain(
        'One year, starting when we publish your page. You pay in two parts: $500 first, then $500 if we accept your business.',
      )
      // The real flow, with the Settings values: 50% by Whish within 7 days to
      // keep the number, returned if not accepted, the rest within 1 month.
      expect(q('[data-payment-terms]').textContent).toBe(
        'Pay the 50% downpayment ($500) by Whish within 7 days to keep your page number. If we do not accept your business, we return the downpayment by Whish to the number it was paid from. If we accept it, the rest ($500) is due within 1 month of acceptance, by Whish or in cash.',
      )
      expect(container.textContent).not.toMatch(/pay only if we accept/i)
      // The company number is never on the shared screen: it goes by email.
      expect(container.textContent).not.toMatch(/96179300350/)
    })

    it('names cash, at the office or the kiosk, for the downpayment of an owner paying in cash', async () => {
      await toStep2Cash()
      routes['/place-submissions/status'] = () => status(true, true)
      await tick(2000)
      await click(button(m.flow.continue))
      expect(q('[data-payment-terms]').textContent).toBe(
        'Pay the 50% downpayment ($500) in cash at our office or at the kiosk within 7 days to keep your page number. If we do not accept your business, we return the downpayment in cash at our office. If we accept it, the rest ($500) is due within 1 month of acceptance, by Whish or in cash.',
      )
      expect(q('[data-payment-terms]').textContent).toContain('or at the kiosk')
    })

    it('shows the price of the chosen layout from the start answer, over the Settings price', async () => {
      routes['/place-submissions'] = () =>
        json(
          {
            ok: true,
            reference: 'VD-12',
            sessionToken: TOKEN,
            uploadUrl: UPLOAD_URL,
            expiresAt: '2026-11-23T10:30:00.000Z',
            price: 200,
            downpaymentAmount: 100,
            currency: 'USD',
          },
          201,
        )
      await toStep3()
      expect(q('[data-price]').textContent).toBe('$200 per year')
      expect(q('[data-payment-terms]').textContent).toContain('($100)')
      expect(container.textContent).not.toContain('$1,000')
    })

    it('takes every payment number from the Settings, never from the copy', async () => {
      routes['/place-submissions/terms'] = () =>
        json({
          ok: true,
          price: 1200,
          currency: 'USD',
          termMonths: 12,
          termsVersion: '2026-11-24',
          downpaymentPercent: 25,
          downpaymentAmount: 300,
          downpaymentDeadlineHours: 24,
          balanceDeadlineDays: 45,
        })
      await toStep3()
      expect(q('[data-payment-terms]').textContent).toBe(
        'Pay the 25% downpayment ($300) by Whish within 1 day to keep your page number. If we do not accept your business, we return the downpayment by Whish to the number it was paid from. If we accept it, the rest ($900) is due within 45 days of acceptance, by Whish or in cash.',
      )
    })

    it('holds Submit until the box is ticked, then finishes with a FRESH token and the locale', async () => {
      await toStep3()
      expect(button(m.flow.submit).disabled).toBe(true)
      await click(q('input[name="acceptTerms"]'))
      expect(button(m.flow.submit).disabled).toBe(false)
      await click(button(m.flow.submit))

      const start = bodyOf(calls('/place-submissions')[0]!)
      const finish = bodyOf(calls('/place-submissions/finish')[0]!)
      // The whole form goes with Submit (2 December 2026): the listing is
      // made from it, the same data step 3 checked.
      expect(finish).toEqual({
        sessionToken: TOKEN,
        acceptedTerms: true,
        turnstileToken: finish.turnstileToken,
        locale: 'en',
        data: start.data,
      })
      expect(finish.turnstileToken).toBeTruthy()
      expect(finish.turnstileToken).not.toBe(start.turnstileToken)
      // The widget was reset after the start call.
      expect(turnstile.resets).toBeGreaterThanOrEqual(1)
    })

    it('a place refused at Submit goes back to the number, keeping the session', async () => {
      await toStep3()
      routes['/place-submissions/finish'] = () =>
        json({ ok: false, code: 'number-unavailable', message: 'x' }, 409)
      await click(q('input[name="acceptTerms"]'))
      await click(button(m.flow.submit))
      // Back on the form, at its number section.
      expect(q('[data-step]').textContent).toBe('Step 3 of 7')
      expect(container.textContent).toContain(m.numbers.justTaken)
      // Typed details stay.
      expect(q<HTMLInputElement>('input[name="name"]').value).toBe('Le Petit Jardin')
    })

    it('goes to the thank-you with the reference', async () => {
      await toStep3()
      await click(q('input[name="acceptTerms"]'))
      await click(button(m.flow.submit))
      expect(q('[data-step]').textContent).toBe('Step 4 of 4')
      expect(q('[role="status"]').textContent).toContain(m.flow.thanks)
      // The owner is sent to their inbox: the downpayment comes before the review.
      expect(m.flow.thanks).toMatch(/check your email to pay the downpayment/i)
      expect(container.textContent).toContain('VD-12')
    })

    it('says the session expired on a 404 from finish', async () => {
      await toStep3()
      routes['/place-submissions/finish'] = () => json({ ok: false, code: 'not-found' }, 404)
      await click(q('input[name="acceptTerms"]'))
      await click(button(m.flow.submit))
      expect(container.textContent).toContain(m.flow.expired)
    })

    it('goes back to the photos step and says why when finish says they are missing', async () => {
      await toStep3()
      routes['/place-submissions/finish'] = () => json({ ok: false, code: 'photos-missing' }, 422)
      await click(q('input[name="acceptTerms"]'))
      await click(button(m.flow.submit))
      expect(q('[data-step]').textContent).toBe('Step 2 of 4')
      expect(q('[role="alert"]').textContent).toBe(m.flow.photosMissing)
      // Continuing clears the stale sentence: it is not shown again on step 3.
      await click(button(m.flow.continue))
      expect(q('[data-step]').textContent).toBe('Step 3 of 4')
      expect(container.textContent).not.toContain(m.flow.photosMissing)
    })

    it('shows a plain sentence when finish refuses the terms or is rate limited', async () => {
      await toStep3()
      await click(q('input[name="acceptTerms"]'))
      routes['/place-submissions/finish'] = () =>
        json({ ok: false, code: 'terms-not-accepted' }, 422)
      await click(button(m.flow.submit))
      expect(q('[role="alert"]').textContent).toBe(m.flow.termsNotAccepted)
      routes['/place-submissions/finish'] = () => new Response('Too many', { status: 429 })
      await click(button(m.flow.submit))
      expect(container.textContent).toContain(m.errors.rateLimited)
    })

    it('lets the owner retry when the price cannot be loaded', async () => {
      routes['/place-submissions/terms'] = () => json({ ok: false }, 500)
      await toStep3()
      expect(container.textContent).toContain(m.flow.termsError)
      expect(button(m.flow.submit).disabled).toBe(true)
      routes['/place-submissions/terms'] = termsReply
      await click(button(m.numbers.retry))
      expect(q('[data-price]').textContent).toBe('$1,000 per year')
    })
  })

  describe('step 4: thank you, and the kiosk reset', () => {
    async function toStep4() {
      await toStep3()
      await click(q('input[name="acceptTerms"]'))
      await click(button(m.flow.submit))
    }

    const nothingLeft = () => {
      const html = container.innerHTML
      for (const secret of ['rita@example.com', '+961 3 000 000', 'Rita Haddad', TOKEN]) {
        expect(html).not.toContain(secret)
      }
      expect(q<HTMLInputElement>('input[name="ownerEmail"]').value).toBe('')
      expect(q<HTMLInputElement>('input[name="ownerPhone"]').value).toBe('')
      expect(q<HTMLInputElement>('input[name="name"]').value).toBe('')
      expect(q('[data-step]').textContent).toBe('Step 1 of 7')
    }

    it('clears itself after 60 seconds', async () => {
      await toStep4()
      await tick(59000)
      expect(q('[data-step]').textContent).toBe('Step 4 of 4')
      await tick(1000)
      nothingLeft()
    })

    it('clears at once on "Start a new one"', async () => {
      await toStep4()
      await click(button(m.flow.startNew))
      nothingLeft()
    })

    it('does not keep the old session: a new start gets its own token', async () => {
      await toStep4()
      await click(button(m.flow.startNew))
      await fillAndPick()
      routes['/place-submissions'] = () =>
        json(
          {
            ok: true,
            reference: 'VD-13',
            sessionToken: 'second-token',
            uploadUrl: 'https://vardenia.test/en/magazine-places/upload#t=second-token',
            expiresAt: 'x',
          },
          201,
        )
      await pressNext()
      await tick(2000)
      const last = bodyOf(calls('/place-submissions/status').at(-1)!)
      expect(last).toEqual({ sessionToken: 'second-token' })
    })
  })

  describe('kiosk idle reset', () => {
    // The Settings hold (3 minutes in termsReply), less the 30 second warning.
    const IDLE = 3 * 60 * 1000 - 30_000

    it('reloads issues once after timeout and lets the next visitor choose', async () => {
      await fillAndPick()
      await tick(IDLE + 31000)
      const requests = calls('/place-submissions/issues?locale=en').length
      await tick(5000)
      expect(calls('/place-submissions/issues?locale=en')).toHaveLength(requests)
      expect(q<HTMLSelectElement>('select[name="issue"]').disabled).toBe(false)
    })

    it('drops a start answer that arrives after an idle reset', async () => {
      await fillAndPick()
      let release!: (r: Response) => void
      routes['/place-submissions'] = () => new Promise<Response>((r) => (release = r))
      await pressNext()
      await tick(IDLE + 31000)
      expect(q('[data-step]').textContent).toBe('Step 1 of 7')
      await act(async () => release(started()))
      expect(q('[data-step]').textContent).toBe('Step 1 of 7')
      expect(q<HTMLInputElement>('input[name="name"]').value).toBe('')
      expect(container.innerHTML).not.toContain(TOKEN)
      expect(calls('/place-submissions/status').length).toBe(0)
    })

    it('drops a finish answer that arrives after a reset', async () => {
      await toStep3()
      let release!: (r: Response) => void
      routes['/place-submissions/finish'] = () => new Promise<Response>((r) => (release = r))
      await click(q('input[name="acceptTerms"]'))
      await click(button(m.flow.submit))
      await tick(IDLE + 31000)
      expect(q('[data-step]').textContent).toBe('Step 1 of 7')
      await act(async () => release(json({ ok: true, reference: 'VD-12' })))
      expect(q('[data-step]').textContent).toBe('Step 1 of 7')
      expect(container.textContent).not.toContain('VD-12')
    })

    it('puts focus on Stay when the warning appears', async () => {
      await fillAndPick()
      await tick(IDLE + 1000)
      expect(document.activeElement).toBe(button(m.flow.idleStay))
    })

    it('warns 30 seconds before the hold runs out, with a countdown and a Stay button', async () => {
      await fillAndPick()
      await tick(IDLE - 1000)
      expect(container.querySelector('[role="alertdialog"]')).toBeNull()
      await tick(1000)
      const dialog = q('[role="alertdialog"]')
      expect(dialog.textContent).toContain(m.flow.idleTitle)
      expect(dialog.textContent).toContain('30 seconds')
    })

    it('Stay dismisses the warning and keeps the form', async () => {
      await fillAndPick()
      await tick(IDLE + 1000)
      await click(button(m.flow.idleStay))
      expect(container.querySelector('[role="alertdialog"]')).toBeNull()
      await tick(IDLE - 2000)
      expect(container.querySelector('[role="alertdialog"]')).toBeNull()
      expect(q<HTMLInputElement>('input[name="name"]').value).toBe('Le Petit Jardin')
    })

    it('clears everything when the 30 seconds run out, token included', async () => {
      await toStep2()
      await tick(IDLE + 31000)
      expect(container.querySelector('[role="alertdialog"]')).toBeNull()
      expect(q('[data-step]').textContent).toBe('Step 1 of 7')
      expect(q<HTMLInputElement>('input[name="ownerEmail"]').value).toBe('')
      expect(container.innerHTML).not.toContain(TOKEN)
      expect(container.innerHTML).not.toContain('Rita')
    })

    it('follows the hold in the Settings, not a fixed 3 minutes', async () => {
      routes['/place-submissions/terms'] = () => json({ ...TERMS_BODY, holdMinutes: 60 })
      // The hold is read when the form mounts: mount it again with the new one.
      await act(async () => root.render(<div />))
      await act(async () => root.render(wrap('en')))
      await fillAndPick()
      await tick(30 * 60 * 1000)
      expect(container.querySelector('[role="alertdialog"]')).toBeNull()
      await tick(29.5 * 60 * 1000)
      expect(q('[role="alertdialog"]').textContent).toContain('30 seconds')
      await tick(31_000)
      expect(q<HTMLInputElement>('input[name="name"]').value).toBe('')
    })

    it('counts input as activity before the warning', async () => {
      await fillAndPick()
      await tick(IDLE - 5000)
      await act(
        async () => void document.dispatchEvent(new Event('pointerdown', { bubbles: true })),
      )
      await tick(IDLE - 5000)
      expect(container.querySelector('[role="alertdialog"]')).toBeNull()
    })

    it('does not run on the thank-you step', async () => {
      await toStep3()
      await click(q('input[name="acceptTerms"]'))
      await click(button(m.flow.submit))
      await tick(30000)
      expect(container.querySelector('[role="alertdialog"]')).toBeNull()
    })
  })
})
