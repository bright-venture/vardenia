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
        <BookingSettings leadTimeMinutes={60} {...props} onChange={onChange} />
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
  it('emits exactly the three allowed keys when the switch is flipped', async () => {
    const onChange = await mount({ enabled: false, noticeHours: 4, durationMode: '2h' })
    const toggle = container.querySelector<HTMLInputElement>('input[role="switch"]')!
    await act(async () => toggle.click())
    expect(onChange).toHaveBeenCalledTimes(1)
    const next = onChange.mock.calls[0]![0]
    expect(Object.keys(next).sort()).toEqual([
      'cancellationNoticeHours',
      'durationMode',
      'enabled',
      'leadTimeMinutes',
    ])
    expect(next).toEqual({
      enabled: true,
      cancellationNoticeHours: 4,
      durationMode: '2h',
      leadTimeMinutes: 60,
    })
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
