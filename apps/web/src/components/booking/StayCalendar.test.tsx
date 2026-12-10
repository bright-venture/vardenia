// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getMessages } from '@vardenia/i18n/messages'
import { StayCalendar } from './StayCalendar'

/** The guest house calendar of taken nights (10 December 2026). */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let host: HTMLDivElement
const fetchMock = vi.fn()

const mount = async (props: Partial<Parameters<typeof StayCalendar>[0]> = {}) => {
  const onPick = vi.fn()
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
        <StayCalendar
          businessId={985}
          locale="en"
          earliestDate="2026-12-11"
          latestDate="2027-12-10"
          checkIn="2026-12-17"
          nights={2}
          onPick={onPick}
          {...props}
        />
      </NextIntlClientProvider>,
    )
  })
  return onPick
}
// "14 December" or "December 14", whichever the runtime's English uses.
const day = (label: string) => {
  const [n, month] = label.split(' ')
  return [...host.querySelectorAll<HTMLButtonElement>('button[aria-label]')].find((b) => {
    const name = b.getAttribute('aria-label')!.split(',')[0]
    return name === `${n} ${month}` || name === `${month} ${n}`
  })!
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
  fetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ ok: true, nights: ['2026-12-14', '2026-12-15'] }),
  })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

describe('StayCalendar', () => {
  it('asks for this listing’s taken nights', async () => {
    await mount()
    expect(fetchMock).toHaveBeenCalledWith(
      '/booking/taken-nights?business=985',
      expect.objectContaining({ signal: expect.anything() }),
    )
  })

  it('crosses out and disables taken nights, and names them', async () => {
    await mount()
    const taken = day('14 December')
    expect(taken.disabled).toBe(true)
    expect(taken.getAttribute('aria-label')).toMatch(/, Taken$/)
    expect(taken.className).toContain('line-through')
  })

  it('disables days before the earliest date', async () => {
    await mount()
    expect(day('10 December').disabled).toBe(true)
  })

  it('makes a free day the check-in when tapped', async () => {
    const onPick = await mount()
    await act(async () => day('20 December').click())
    expect(onPick).toHaveBeenCalledWith('2026-12-20')
  })

  it('shades the chosen stay and leaves check-out free', async () => {
    await mount()
    expect(day('17 December').className).toContain('bg-cedar-900')
    expect(day('18 December').className).toContain('bg-cedar-900')
    expect(day('19 December').className).not.toContain('bg-cedar-900')
    expect(host.textContent).not.toContain('One or more of these nights is taken')
  })

  it('warns when the chosen stay runs into a taken night', async () => {
    await mount({ checkIn: '2026-12-13', nights: 2 })
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      'One or more of these nights is taken',
    )
  })

  it('shows nothing when the nights cannot be loaded', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({}) })
    await mount()
    expect(host.textContent).toBe('')
  })
})
