// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import messages from '../../../../packages/i18n/src/messages/en.json'
import { VisitConfirmer } from './VisitConfirmer'

/** The page says which account confirmed, or which one was refused. */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root
let host: HTMLDivElement

const show = async (answer: object, account = 'Rana K.') => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ json: async () => answer })),
  )
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <VisitConfirmer token="abc" account={account} />
      </NextIntlClientProvider>,
    )
  })
  return host.textContent ?? ''
}

const recorded = { ok: true, amount: 60, businessName: 'Beit', already: false }

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

describe('VisitConfirmer', () => {
  it('says who confirmed the visit', async () => {
    const text = await show(recorded)
    expect(text).toContain('Visit recorded')
    expect(text).toContain('Confirmed as Rana K.')
  })

  it('says who is signed in when the booking is on another account', async () => {
    const text = await show({ ok: false, code: 'not-yours' })
    expect(text).toContain('Signed in as Rana K.')
    expect(text).not.toContain('Confirmed as')
  })

  it('names nobody for any other refusal', async () => {
    expect(await show({ ok: false, code: 'stale' })).not.toContain('Rana')
  })

  it('lets a guest who scanned dispute the amount, never say they did not come', async () => {
    await show(recorded)
    const press = (button: Element) =>
      act(async () => void button.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    await press(host.querySelector('button')!)
    expect([...host.querySelectorAll('option')].map((o) => o.value)).toEqual(['amount-differs'])

    const input = host.querySelector<HTMLInputElement>('input[name="amount"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '45')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await press(host.querySelector('[data-send-report]')!)
    const [url, init] = vi.mocked(fetch).mock.calls.at(-1)!
    expect(url).toBe('/booking/visit/report')
    expect(JSON.parse(String(init!.body))).toEqual({
      token: 'abc',
      reason: 'amount-differs',
      amount: 45,
    })
  })

  it('leaves the line out when the account has no name', async () => {
    expect(await show(recorded, '')).not.toContain('Confirmed as')
  })
})
