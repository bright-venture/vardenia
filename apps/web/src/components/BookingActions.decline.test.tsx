// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { BookingActions } from './BookingActions'

/**
 * Declining a restaurant request (Task 5, 4 December 2026): a reason and what
 * the restaurant can offer today, both sent in the one PATCH. Other listings
 * keep the single reason field.
 */

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../i18n/routing', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

let root: Root | undefined
let container: HTMLDivElement

async function mount(restaurant: boolean) {
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    root = createRoot(container)
    root.render(
      <NextIntlClientProvider locale="en" messages={getMessages('en')}>
        <BookingActions
          id={5}
          status="pending"
          ended={false}
          stage="closed"
          restaurant={restaurant}
        />
      </NextIntlClientProvider>,
    )
  })
}

const click = async (el: Element) =>
  act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })

const type = async (el: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(async () => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement
    Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })

const openDecline = async () => {
  const button = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Decline')
  await click(button!)
}

afterEach(async () => {
  await act(async () => root?.unmount())
  container?.remove()
  vi.unstubAllGlobals()
})

describe('declining at a restaurant', () => {
  it('shows a reason field and an availability field', async () => {
    await mount(true)
    await openDecline()
    expect(container.querySelector('[id^="reason-"]')).not.toBeNull()
    const availability = container.querySelector<HTMLTextAreaElement | HTMLInputElement>(
      '[id^="availability-"]',
    )
    expect(availability).not.toBeNull()
    expect(availability!.maxLength).toBe(300)
    expect(container.querySelector<HTMLInputElement>('[id^="reason-"]')!.maxLength).toBe(500)
  })

  it('sends both in the one PATCH body', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchMock)
    await mount(true)
    await openDecline()
    await type(container.querySelector('[id^="reason-"]')!, ' Fully booked ')
    await type(container.querySelector('[id^="availability-"]')!, 'A table for 2 at 21:30')
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    const body = JSON.parse(fetchMock.mock.calls[0]?.[1].body)
    expect(body).toEqual({
      status: 'cancelled',
      declineReason: 'Fully booked',
      availabilityToday: 'A table for 2 at 21:30',
    })
  })

  it('leaves out an availability nobody typed', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchMock)
    await mount(true)
    await openDecline()
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body)).toEqual({ status: 'cancelled' })
  })
})

describe('declining elsewhere (unchanged)', () => {
  it('shows only the reason field and sends no availability', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchMock)
    await mount(false)
    await openDecline()
    expect(container.querySelector('[id^="availability-"]')).toBeNull()
    await type(container.querySelector('[id^="reason-"]')!, 'Closed')
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1].body)).toEqual({
      status: 'cancelled',
      declineReason: 'Closed',
    })
  })
})
