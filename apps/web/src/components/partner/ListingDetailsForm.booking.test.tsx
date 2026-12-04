// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { ListingDetailsForm, type DetailsFormListing } from './ListingDetailsForm'
import { emptyDraft, type ListingDraft } from '../../lib/partner-listing-edit'

/**
 * Restaurant booking (4 December 2026, Task 6): a restaurant's form carries the
 * opening hours and the booking settings; a hotel's and a guest house's do not,
 * except the cancellation notice (Task 12b).
 * Switching booking on with no hours is refused on the page, before any save.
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

async function mount(kinds: DetailsFormListing['kinds'], initial: Partial<ListingDraft> = {}) {
  const listing: DetailsFormListing = {
    id: 7,
    name: 'Em Sherif',
    kinds,
    descriptionEditable: true,
    requiredName: null,
    initial: { ...emptyDraft(), ...initial },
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

const submit = () =>
  act(async () => {
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })

describe('ListingDetailsForm: restaurant booking controls', () => {
  it('shows hours and booking settings on a restaurant', async () => {
    await mount({ hotel: false, getaway: false, seating: true })
    expect(container.querySelector('input[role="switch"]')).not.toBeNull()
    expect(container.querySelector('[data-add-day="mon"]')).not.toBeNull()
  })

  it.each([
    ['a hotel', { hotel: true, getaway: false, seating: false }],
    ['a guest house', { hotel: false, getaway: true, seating: false }],
  ])('shows neither on %s', async (_name, kinds) => {
    await mount(kinds)
    expect(container.querySelector('input[role="switch"]')).toBeNull()
    expect(container.querySelector('[data-add-day]')).toBeNull()
  })

  /*
   * Task 12b: a hotel's and a guest house's form carry the cancellation
   * notice, alone: no booking switch, no table duration, no hours, no menu.
   */
  const noticeInputs = () =>
    [...container.querySelectorAll<HTMLInputElement>('input[type="number"]')].filter((input) =>
      /Cancellation notice/.test(
        container.querySelector(`label[for="${input.id}"]`)?.textContent ?? '',
      ),
    )

  it.each([
    ['a hotel', { hotel: true, getaway: false, seating: false }],
    ['a guest house', { hotel: false, getaway: true, seating: false }],
  ])('shows the cancellation notice alone on %s', async (_name, kinds) => {
    await mount(kinds)
    expect(noticeInputs()).toHaveLength(1)
    expect(container.textContent).toContain(getMessages('en').partnerDetails.cancellationTitle)
    expect(container.querySelector('input[type="radio"][value="open"]')).toBeNull()
    expect(container.textContent).not.toContain(getMessages('en').partnerDetails.menuTitle)
  })

  it('shows no notice on any other kind of place', async () => {
    await mount({ hotel: false, getaway: false, seating: false })
    expect(noticeInputs()).toHaveLength(0)
  })

  it('shows one notice, in the full settings, on a hotel that is also a restaurant', async () => {
    await mount({ hotel: true, getaway: false, seating: true })
    expect(noticeInputs()).toHaveLength(1)
    expect(container.querySelector('input[role="switch"]')).not.toBeNull()
  })

  it('saves a hotel notice as that one key', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ doc: {} }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await mount({ hotel: true, getaway: false, seating: false })
    const input = noticeInputs()[0]!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(input, '24')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await submit()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const calls = fetchMock.mock.calls as unknown as [string, { body: string }][]
    expect(JSON.parse(calls[0]![1].body)).toEqual({
      booking: { cancellationNoticeHours: 24, leadTimeMinutes: 60 },
    })
  })

  it('refuses to switch booking on with no opening hours, and sends nothing', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await mount({ hotel: false, getaway: false, seating: true })
    await act(async () =>
      container.querySelector<HTMLInputElement>('input[role="switch"]')!.click(),
    )
    await submit()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(container.textContent).toContain(
      getMessages('en').partnerDetails.hoursRequiredForBooking,
    )
  })

  it('saves booking on once there are hours, sending the three keys only', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ doc: {} }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await mount(
      { hotel: false, getaway: false, seating: true },
      { openingHours: [{ id: 'h1', day: 'mon', opens: '12:00', closes: '23:00', closed: false }] },
    )
    await act(async () =>
      container.querySelector<HTMLInputElement>('input[role="switch"]')!.click(),
    )
    await submit()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const calls = fetchMock.mock.calls as unknown as [string, { body: string }][]
    const body = JSON.parse(calls[0]![1].body) as Record<string, unknown>
    expect(Object.keys(body)).toEqual(['booking'])
    expect(Object.keys(body.booking as object).sort()).toEqual([
      'cancellationNoticeHours',
      'durationMode',
      'enabled',
      'leadTimeMinutes',
    ])
  })

  /*
   * Final review round 2: the form and the server agree. A hotel also filed as
   * a restaurant books rooms and may switch on without hours; a restaurant
   * whose only session closes at 24:00 has no hours the booking path can read.
   */
  it('lets a hotel that is also a restaurant switch booking on without hours', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ doc: {} }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await mount({ hotel: true, getaway: false, seating: true })
    await act(async () =>
      container.querySelector<HTMLInputElement>('input[role="switch"]')!.click(),
    )
    await submit()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(container.textContent).not.toContain(
      getMessages('en').partnerDetails.hoursRequiredForBooking,
    )
  })

  it('refuses a restaurant whose only session closes at 24:00, and says to write 00:00', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await mount(
      { hotel: false, getaway: false, seating: true },
      { openingHours: [{ id: 'h1', day: 'fri', opens: '12:00', closes: '24:00', closed: false }] },
    )
    await act(async () =>
      container.querySelector<HTMLInputElement>('input[role="switch"]')!.click(),
    )
    await submit()
    expect(fetchMock).not.toHaveBeenCalled()
    const message = getMessages('en').partnerDetails.hoursRequiredForBooking
    expect(message).toContain('00:00')
    expect(container.textContent).toContain(message)
  })
})
