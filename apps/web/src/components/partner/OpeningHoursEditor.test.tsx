// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import type { OpeningHour } from '../../lib/hours'
import { OpeningHoursEditor, openingHoursProblems } from './OpeningHoursEditor'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let container: HTMLDivElement
afterEach(() => {
  act(() => root?.unmount())
  container?.remove()
  root = undefined
})

async function mount(value: OpeningHour[], onChange = vi.fn()) {
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    root = createRoot(container)
    root.render(
      <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
        <OpeningHoursEditor value={value} onChange={onChange} dir="ltr" />
      </NextIntlClientProvider>,
    )
  })
  return onChange
}

const click = (el: Element | null | undefined) =>
  act(async () => {
    el?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })

describe('OpeningHoursEditor', () => {
  it('adds a row for a day, several per day allowed', async () => {
    const onChange = await mount([{ day: 'mon', opens: '12:00', closes: '15:00', closed: false }])
    const add = container.querySelector<HTMLButtonElement>('[data-add-day="mon"]')
    expect(add).not.toBeNull()
    await click(add)
    expect(onChange).toHaveBeenCalledTimes(1)
    const next = onChange.mock.calls[0]![0] as OpeningHour[]
    expect(next).toHaveLength(2)
    expect(next[0]).toMatchObject({ day: 'mon', opens: '12:00', closes: '15:00' })
    expect(next[1]).toMatchObject({ day: 'mon', opens: '', closes: '', closed: false })
  })

  it('removes exactly the row asked for and emits the array', async () => {
    const onChange = await mount([
      { day: 'mon', opens: '12:00', closes: '15:00', closed: false },
      { day: 'mon', opens: '19:00', closes: '23:00', closed: false },
      { day: 'tue', opens: '19:00', closes: '23:00', closed: false },
    ])
    const remove = container.querySelectorAll('[data-remove-row]')
    expect(remove).toHaveLength(3)
    await click(remove[0])
    expect(onChange).toHaveBeenCalledWith([
      { day: 'mon', opens: '19:00', closes: '23:00', closed: false },
      { day: 'tue', opens: '19:00', closes: '23:00', closed: false },
    ])
  })

  it('emits the typed time', async () => {
    const onChange = await mount([{ day: 'wed', opens: '', closes: '', closed: false }])
    const input = container.querySelector<HTMLInputElement>('input[data-field="opens"]')!
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      setter.call(input, '09:30')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(onChange.mock.calls[0]![0]).toEqual([
      { day: 'wed', opens: '09:30', closes: '', closed: false },
    ])
  })

  it('flags a time that is not 24-hour HH:MM', async () => {
    await mount([{ day: 'mon', opens: '9am', closes: '23:00', closed: false }])
    expect(container.querySelector('[aria-invalid="true"]')).not.toBeNull()
  })
})

describe('openingHoursProblems', () => {
  it('accepts the admin field times, including 24:00 and past-midnight closes', () => {
    expect(
      openingHoursProblems([
        { day: 'fri', opens: '20:00', closes: '02:00', closed: false },
        { day: 'sat', opens: '09:00', closes: '24:00', closed: false },
      ]),
    ).toEqual([])
  })
  it('reports bad and missing times by row index', () => {
    expect(
      openingHoursProblems([
        { day: 'mon', opens: '9.00', closes: '23:00', closed: false },
        { day: 'tue', opens: '09:00', closes: '', closed: false },
        { day: 'wed', closed: true },
      ]),
    ).toEqual([0, 1])
  })
})
