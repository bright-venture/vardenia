// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { BookingSettings } from './BookingSettings'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let container: HTMLDivElement
afterEach(() => {
  act(() => root?.unmount())
  container?.remove()
  root = undefined
})

async function mount(props: {
  enabled: boolean
  noticeHours: number | null
  durationMode: '2h' | 'open'
  leadTimeMinutes?: number | null
}) {
  const onChange = vi.fn()
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    root = createRoot(container)
    root.render(
      <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
        <BookingSettings
          leadTimeMinutes={60}
          lastBookingMinutes={60}
          {...props}
          onChange={onChange}
        />
      </NextIntlClientProvider>,
    )
  })
  return onChange
}

const setValue = (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })

describe('BookingSettings', () => {
  // Booking on or off is the admin's switch (7 December 2026): the owner
  // reads which, and gets no control for it.
  it.each([
    [true, 'on', 'Online booking is on.'],
    [false, 'off', 'Online booking is off.'],
  ])('shows booking as a sentence, with no switch (enabled %s)', async (enabled, state, text) => {
    await mount({ enabled, noticeHours: 4, durationMode: '2h' })
    expect(container.querySelector('input[role="switch"]')).toBeNull()
    expect(container.querySelector('input[type="checkbox"]')).toBeNull()
    const status = container.querySelector(`[data-booking-status="${state}"]`)!
    expect(status.textContent).toContain(text)
    expect(status.textContent).toContain('contact the Vardenia team')
  })

  it('last booking: four choices, an hour to start with', async () => {
    const onChange = await mount({ enabled: true, noticeHours: 4, durationMode: '2h' })
    const select = container.querySelector('select')!
    expect([...select.options].map((o) => o.textContent)).toEqual([
      '30 minutes',
      '1 hour',
      '1 hour 30 minutes',
      '2 hours',
    ])
    expect(select.value).toBe('60')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, '90')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ lastBookingMinutes: 90 }))
  })

  it('lead time: shown in hours, sent in minutes', async () => {
    const onChange = await mount({ enabled: true, noticeHours: null, durationMode: '2h' })
    const input = container.querySelector<HTMLInputElement>('input[max="24"]')!
    expect(input.value).toBe('1')
    await setValue(input, '2.5')
    expect(onChange.mock.calls[0]![0].leadTimeMinutes).toBe(150)
    await setValue(input, '')
    expect(onChange.mock.calls[1]![0].leadTimeMinutes).toBeNull()
  })

  it('notice hours: a number, or empty for none', async () => {
    const onChange = await mount({ enabled: true, noticeHours: 4, durationMode: '2h' })
    const input = container.querySelector<HTMLInputElement>('input[type="number"]')!
    expect(input.min).toBe('0')
    expect(input.max).toBe('72')
    await setValue(input, '')
    expect(onChange.mock.calls[0]![0]).toEqual({
      enabled: true,
      cancellationNoticeHours: null,
      durationMode: '2h',
      lastBookingMinutes: 60,
      leadTimeMinutes: 60,
    })
    await setValue(input, '24')
    expect(onChange.mock.calls[1]![0].cancellationNoticeHours).toBe(24)
  })

  it('offers 2 hours or open, and nothing about auto-confirm', async () => {
    const onChange = await mount({ enabled: true, noticeHours: null, durationMode: '2h' })
    const radios = container.querySelectorAll<HTMLInputElement>('input[type="radio"]')
    expect(radios).toHaveLength(2)
    await act(async () => radios[1]!.click())
    expect(onChange.mock.calls[0]![0].durationMode).toBe('open')
    expect(container.innerHTML.toLowerCase()).not.toContain('autoconfirm')
    expect(container.textContent!.toLowerCase()).not.toContain('auto-confirm')
  })
})
