// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { BookingForm } from './BookingForm'
import { bookingFormModel } from '../lib/booking-form'
import type { BookingRules } from '../lib/availability'

/**
 * The restaurant form (Task 4, 4 December 2026): a day and a time, no
 * duration, and only `start` sent - the server works out the end.
 */

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../i18n/routing', () => ({
  Link: (props: ComponentProps<'a'>) => <a {...props} />,
  usePathname: () => '/directory/em-sherif',
}))

const NOW = new Date('2026-12-10T08:00:00Z')
const rules: BookingRules = { enabled: true, minDurationMinutes: 90, maxDurationMinutes: 180 }

let root: Root | undefined
let container: HTMLDivElement

async function mount(restaurant: boolean, over: Partial<BookingRules> = {}) {
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    root = createRoot(container)
    root.render(
      <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
        <BookingForm
          businessId={42}
          model={bookingFormModel({ ...rules, ...over }, NOW, { restaurant })}
          locale="en"
        />
      </NextIntlClientProvider>,
    )
  })
}

async function submit() {
  await act(async () => {
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}

// The booking POST, not the calendar's closed-days GET (14 December 2026).
const sent = (fetchMock: ReturnType<typeof vi.fn>) =>
  JSON.parse(
    fetchMock.mock.calls.find(
      (call) => (call[1] as { method?: string } | undefined)?.method === 'POST',
    )?.[1].body,
  ) as Record<string, unknown>

afterEach(async () => {
  await act(async () => root?.unmount())
  container?.remove()
  vi.unstubAllGlobals()
})

describe('BookingForm at a restaurant', () => {
  it('asks for the time beside the party, after the calendar', async () => {
    await mount(true)
    const row = container.querySelector('input[type="time"]')!.closest('.grid')!
    expect(row.querySelector('input[type="date"]')).toBeNull()
    expect(row.querySelector('[id$="-party"]')).not.toBeNull()
  })

  it('is empty again for another booking', async () => {
    const answer = { ok: true, reference: 'ABC123', status: 'pending', email: 'g@example.com' }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => answer }),
    )
    await mount(true)
    const phone = () => container.querySelector('input[type="tel"]') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        phone(),
        '03123456',
      )
      phone().dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(phone().value).toBe('03123456')
    await submit()
    expect(container.textContent).toContain('ABC123')
    await act(async () => {
      ;[...container.querySelectorAll('button')]
        .find((button) => button.textContent === 'Make another booking')!
        .click()
    })
    expect(phone().value).toBe('')
  })

  it('shows no duration select', async () => {
    await mount(true)
    expect(container.querySelector('select[id$="-duration"]')).toBeNull()
    expect(container.querySelector('input[type="time"]')).not.toBeNull()
  })

  it('sends only start: no end', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchMock)
    await mount(true)
    await submit()
    const body = sent(fetchMock)
    expect(typeof body.start).toBe('string')
    expect(body).not.toHaveProperty('end')
  })
})

/** PRD B3 (final review): the guest sees how long the table is held. */
describe('BookingForm at a restaurant: the duration tag', () => {
  it('says the table is held for two hours, unset included', async () => {
    await mount(true)
    expect(container.textContent).toContain('Your table is held for 2 hours.')
  })

  it('says until closing for an open booking', async () => {
    await mount(true, { durationMode: 'open' } as Partial<BookingRules>)
    expect(container.textContent).toContain(
      'Open booking: your table is yours until the restaurant closes.',
    )
    expect(container.textContent).not.toContain('held for 2 hours')
  })
})

describe('BookingForm elsewhere (unchanged)', () => {
  it('asks for the time beside the date', async () => {
    await mount(false)
    const row = container.querySelector('input[type="time"]')!.closest('.grid')!
    expect(row.querySelector('input[type="date"]')).not.toBeNull()
    expect(row.querySelector('[id$="-party"]')).toBeNull()
  })

  it('says nothing about a table being held', async () => {
    await mount(false)
    expect(container.textContent).not.toMatch(/held for|Open booking/)
  })

  it('keeps the duration select and sends an end', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchMock)
    await mount(false)
    expect(container.querySelector('select[id$="-duration"]')).not.toBeNull()
    await submit()
    const body = sent(fetchMock)
    expect(new Date(String(body.end)).getTime() - new Date(String(body.start)).getTime()).toBe(
      90 * 60_000,
    )
  })
})
