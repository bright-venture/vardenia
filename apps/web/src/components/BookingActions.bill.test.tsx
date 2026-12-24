// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { BookingActions } from './BookingActions'

/**
 * The owner's card after a visit (visit-confirmation, Task 5): enter the bill,
 * show the QR, wait for the guest. There is no "Mark as done" any more.
 */

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const refresh = vi.fn()
vi.mock('../i18n/routing', () => ({ useRouter: () => ({ refresh }) }))

let root: Root | undefined
let container: HTMLDivElement

type Props = Parameters<typeof BookingActions>[0]

async function mount(props: Partial<Props> & Pick<Props, 'stage'>) {
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    root = createRoot(container)
    root.render(
      <NextIntlClientProvider locale="en" messages={getMessages('en')}>
        <BookingActions id={5} status="confirmed" ended {...props} />
      </NextIntlClientProvider>,
    )
  })
}

const click = async (el: Element) =>
  act(async () => {
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })

const type = async (el: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })

const button = (text: string) =>
  [...container.querySelectorAll('button')].find((b) => b.textContent === text)

const QR = 'data:image/svg+xml;base64,AAAA'

afterEach(async () => {
  await act(async () => root?.unmount())
  container?.remove()
  vi.unstubAllGlobals()
  refresh.mockClear()
})

describe('before the bill', () => {
  it('offers "Enter the bill", no QR and never "Mark as done"', async () => {
    await mount({ stage: 'before-bill', amount: null })
    expect(button('Enter the bill')).toBeTruthy()
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).not.toContain('Mark as done')
  })

  it('offers a nightlife venue no cancel once the booking has started', async () => {
    await mount({
      stage: 'before-bill',
      ended: false,
      started: true,
      ownerMoves: { mayCancel: false, mayMarkNoShow: true },
    })
    expect(button('Enter the bill')).toBeTruthy()
    expect(button('Cancel booking')).toBeUndefined()
    expect(button('Did not arrive')).toBeTruthy()
  })

  it('saves the amount with a PATCH of { amount } only', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    await mount({ stage: 'before-bill', amount: null })
    await click(button('Enter the bill')!)
    await type(container.querySelector('input')!, '45.50')
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/bookings/5')
    expect(init.method).toBe('PATCH')
    expect(JSON.parse(init.body as string)).toEqual({ amount: 45.5 })
    expect(refresh).toHaveBeenCalled()
  })

  const submitBill = () =>
    act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
  const choose = async (value: string) =>
    act(async () => {
      const select = container.querySelector('select')!
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(
        select,
        value,
      )
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
  const bodyOf = (fetchMock: ReturnType<typeof vi.fn>) =>
    JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string)

  it('offers a package at its booked price, in one click, even after Close', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    await mount({ stage: 'before-bill', amount: null, fixedBill: 450 })
    await click(button('Enter the bill')!)
    await click(button('Close')!)
    await click(button('Enter the bill')!)
    expect(container.textContent).toContain('As booked: $450.00')
    expect(container.querySelector('input[type="text"]')).toBeNull()
    await submitBill()
    expect(bodyOf(fetchMock)).toEqual({ amount: 450 })
  })

  it('takes another bill for a package only with a reason, and a note for "other"', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    await mount({ stage: 'before-bill', amount: null, fixedBill: 450 })
    await click(button('Enter the bill')!)
    await click(container.querySelectorAll('input[type="radio"]')[1]!)
    await type(container.querySelector('input[id="bill-5"]')!, '60')
    await submitBill()
    expect(container.textContent).toContain('Choose why the bill is different.')
    await choose('other')
    await submitBill()
    expect(container.textContent).toContain('Write a short note')
    expect(fetchMock).not.toHaveBeenCalled()
    await choose('no-package')
    await submitBill()
    expect(bodyOf(fetchMock)).toEqual({
      amount: 60,
      billChangeReason: 'no-package',
      billChangeNote: null,
    })
  })

  it('offers a stay at its booked price, with the reasons that fit a stay', async () => {
    await mount({ stage: 'before-bill', amount: null, fixedBill: 320, stay: true })
    await click(button('Enter the bill')!)
    expect(container.textContent).toContain('As booked: $320.00')
    expect(container.textContent).toContain('The price agreed when the guest booked')
    await click(container.querySelectorAll('input[type="radio"]')[1]!)
    expect([...container.querySelectorAll('option')].map((o) => o.value)).toEqual([
      '',
      'guest-count',
      'ordered-more',
      'other',
    ])
  })

  it('shows the booked price and the reason beside the code', async () => {
    await mount({
      stage: 'awaiting-scan',
      amount: 60,
      qr: QR,
      fixedBill: 450,
      billChange: { booked: 450, reason: 'no-package', note: null },
    })
    expect(container.textContent).toContain('Booked at $450.00 · Package not taken')
  })

  it('refuses an unreadable amount without sending anything', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await mount({ stage: 'before-bill', amount: null })
    await click(button('Enter the bill')!)
    await type(container.querySelector('input')!, 'abc')
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(container.querySelector('[role="alert"]')).toBeTruthy()
  })

  it('still asks once before "Did not arrive"', async () => {
    await mount({ stage: 'before-bill', amount: null })
    await click(button('Did not arrive')!)
    expect(container.querySelector('[role="group"]')).toBeTruthy()
  })
})

describe('awaiting the scan', () => {
  const props = {
    stage: 'awaiting-scan' as const,
    amount: 45.5,
    qr: QR,
    // 2026-12-01 10:00 UTC = 12:00 in Beirut (winter, UTC+2); +24 h = next day 12:00
    amountEnteredAt: '2026-12-01T10:00:00.000Z',
  }

  it('shows the QR, the amount and when it completes by itself, in Beirut time', async () => {
    await mount(props)
    const img = container.querySelector('img')!
    expect(img.getAttribute('src')).toBe(QR)
    expect(container.textContent).toContain('$45.50')
    expect(container.textContent).toContain('Waiting for the guest to scan')
    expect(container.textContent).toContain('completes by itself at')
    expect(container.textContent).toContain('12:00')
    expect(container.textContent).not.toContain('Mark as done')
  })

  it('"Change the amount" re-enters the field and PATCHes { amount } only', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    await mount(props)
    await click(button('Change the amount')!)
    await type(container.querySelector('input')!, '50')
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(JSON.parse(init.body as string)).toEqual({ amount: 50 })
  })
})

describe('no-show and the bill', () => {
  it('is hidden while awaiting the scan', async () => {
    await mount({ stage: 'awaiting-scan', amount: 45.5, qr: QR })
    expect(button('Did not arrive')).toBeUndefined()
  })
})

describe('cancel and the bill', () => {
  it('is offered before a bill is entered', async () => {
    await mount({ stage: 'before-bill', amount: null })
    expect(button('Cancel booking')).toBeTruthy()
  })

  it('is hidden while awaiting the scan', async () => {
    await mount({ stage: 'awaiting-scan', amount: 45.5, qr: QR })
    expect(button('Cancel booking')).toBeUndefined()
    expect(button('Cancel')).toBeUndefined()
  })
})

describe('completed', () => {
  const done = {
    status: 'completed' as const,
    amount: 45.5,
    visitConfirmedAt: '2026-12-01T18:30:00.000Z',
  }

  it('says "Confirmed by the guest" for a scan, with the amount and time', async () => {
    await mount({ ...done, stage: 'confirmed', visitConfirmedBy: 'scan' })
    expect(container.textContent).toContain('Confirmed by the guest')
    expect(container.textContent).toContain('$45.50')
    expect(container.textContent).toContain('20:30')
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('button')).toBeNull()
  })

  it('says "Completed without a scan" for auto', async () => {
    await mount({ ...done, stage: 'confirmed', visitConfirmedBy: 'auto' })
    expect(container.textContent).toContain('Completed without a scan')
    expect(container.textContent).toContain('$45.50')
  })

  it('shows only the amount for an older completed booking', async () => {
    await mount({ status: 'completed', amount: 45.5, stage: 'closed' })
    expect(container.textContent).toContain('$45.50')
    expect(container.textContent).not.toContain('Confirmed by the guest')
    expect(container.textContent).not.toContain('without a scan')
  })

  it('offers nothing on a completed booking with no amount (staff fix it)', async () => {
    await mount({ status: 'completed', amount: null, stage: 'closed' })
    expect(container.querySelector('button')).toBeNull()
  })
  describe('while the bill flow is hidden (billing=false)', () => {
    it('offers no "Enter the bill" on a started, confirmed booking', async () => {
      await mount({ stage: 'before-bill', billing: false })
      expect(container.textContent).not.toContain('Enter the bill')
    })

    it('shows no QR or waiting text on a booking that has a bill', async () => {
      await mount({
        stage: 'awaiting-scan',
        billing: false,
        amount: 45.5,
        qr: 'data:image/png;base64,AAAA',
        amountEnteredAt: '2026-12-10T10:00:00Z',
      })
      expect(container.querySelector('img')).toBeNull()
      expect(container.textContent).not.toContain('$45.50')
    })

    it('shows nothing on a completed booking', async () => {
      await mount({
        status: 'completed',
        stage: 'confirmed',
        billing: false,
        amount: 45.5,
        visitConfirmedBy: 'scan',
      })
      expect(container.textContent).toBe('')
    })
  })
})
