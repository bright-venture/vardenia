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
  // Booking on or off is the admin's switch (7 December 2026): a sentence, no checkbox.
  it('shows hours and the booking status (no switch) on a restaurant', async () => {
    await mount({ hotel: false, getaway: false, seating: true })
    expect(container.querySelector('[data-booking-status="off"]')).not.toBeNull()
    expect(container.querySelector('input[role="switch"]')).toBeNull()
    expect(container.querySelector('[data-add-day="mon"]')).not.toBeNull()
  })

  it.each([
    ['a hotel', { hotel: true, getaway: false, seating: false }],
    ['a guest house', { hotel: false, getaway: true, seating: false }],
  ])('shows neither on %s', async (_name, kinds) => {
    await mount(kinds)
    expect(container.querySelector('[data-booking-status]')).toBeNull()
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
    expect(container.querySelector('[data-booking-status]')).not.toBeNull()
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
      booking: {
        checkInTime: null,
        checkOutTime: null,
        cancellationNoticeHours: 24,
        leadTimeMinutes: 60,
        maxAdvanceDays: 365,
      },
    })
  })

  const bookingOn: Partial<ListingDraft> = {
    booking: { ...emptyDraft().booking, enabled: true },
    openingHours: [{ id: 'h1', day: 'mon', opens: '12:00', closes: '23:00', closed: false }],
  }
  const restaurant = { hotel: false, getaway: false, seating: true }

  it('refuses clearing the hours while booking is on, and sends nothing', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await mount(restaurant, bookingOn)
    await act(async () => container.querySelector<HTMLButtonElement>('[data-remove-row]')!.click())
    await submit()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(container.textContent).toContain(
      getMessages('en').partnerDetails.hoursRequiredForBooking,
    )
  })

  it('saves the booking settings without ever sending enabled', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ doc: {} }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await mount(restaurant, bookingOn)
    await act(async () =>
      container.querySelector<HTMLInputElement>('input[type="radio"][value="open"]')!.click(),
    )
    await submit()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const calls = fetchMock.mock.calls as unknown as [string, { body: string }][]
    const body = JSON.parse(calls[0]![1].body) as Record<string, unknown>
    expect(Object.keys(body)).toEqual(['booking'])
    expect(Object.keys(body.booking as object).sort()).toEqual([
      'cancellationNoticeHours',
      'durationMode',
      'leadTimeMinutes',
      'maxAdvanceDays',
      'maxPartySize',
      'minPartySize',
    ])
    expect((body.booking as { durationMode: string }).durationMode).toBe('open')
  })

  it('refuses a restaurant whose only session closes at 24:00 while booking is on, and says to write 00:00', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await mount(restaurant, bookingOn)
    const closes = container.querySelector<HTMLInputElement>('input[data-field="closes"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        closes,
        '24:00',
      )
      closes.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await submit()
    expect(fetchMock).not.toHaveBeenCalled()
    const message = getMessages('en').partnerDetails.hoursRequiredForBooking
    expect(message).toContain('00:00')
    expect(container.textContent).toContain(message)
  })
})
