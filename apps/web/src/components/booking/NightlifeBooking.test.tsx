// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, StrictMode, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { NightlifeBooking } from './NightlifeBooking'
import { bookingFormModel } from '../../lib/booking-form'
import type { NightlifePublic } from '../../lib/nightlife-config'

/**
 * The nightlife booking form (17 December 2026): four steps, the venue's own
 * table types, packages and extras, a running total, and house rules. It never
 * sends a price.
 */

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../../i18n/routing', () => ({
  Link: (props: ComponentProps<'a'>) => <a {...props} />,
  usePathname: () => '/directory/harbor-room',
}))

// The calendar has its own tests, and reads its closed nights from the server.
vi.mock('./StayCalendar', () => ({
  StayCalendar: (props: { onPick: (day: string) => void; checkIn: string; single?: boolean }) => (
    <button
      type="button"
      data-calendar={props.checkIn}
      data-single={props.single}
      onClick={() => props.onPick('2026-12-18')}
    >
      pick a night
    </button>
  ),
}))

const NOW = new Date('2026-12-10T08:00:00Z')
const model = bookingFormModel({ enabled: true, maxPartySize: 12 }, NOW, { restaurant: true })

const full: NightlifePublic = {
  eventNights: [
    { id: 'n1', name: 'Oriental Fridays', type: 'oriental-night', day: 'fri' },
    { id: 'n2', name: 'Closed Saturday', day: 'sat', closed: true },
  ],
  tableTypes: [
    { id: 'lounge', name: 'Lounge seating', minSeats: 2, maxSeats: 4 },
    { id: 'bar', name: 'Bar seating', minSeats: 1, maxSeats: 2 },
  ],
  packages: [
    { id: 'pros', name: 'Prosecco for Two', price: 30, unit: 'per-table', maxGuests: 2 },
    { id: 'open', name: 'Open Bar', price: 45, unit: 'per-guest', minGuests: 2 },
    { id: 'fri', name: 'Friday Special', price: 60, unit: 'per-table', nights: ['n1'] },
  ],
  extras: [{ id: 'cake', name: 'Birthday cake', price: 10, unit: 'each' }],
  rules: { minAge: 18, dressCode: 'Smart casual', holdMinutes: 15 },
  hasOptions: true,
  hasRules: true,
}
const bare: NightlifePublic = {
  eventNights: [],
  tableTypes: [],
  packages: [],
  extras: [],
  rules: null,
  hasOptions: false,
  hasRules: false,
}

let root: Root | undefined
let container: HTMLDivElement

async function mount(nightlife: NightlifePublic) {
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    root = createRoot(container)
    root.render(
      <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
        <NightlifeBooking businessId={9} model={model} locale="en" nightlife={nightlife} />
      </NextIntlClientProvider>,
    )
  })
}

const setValue = async (
  el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  value: string,
) => {
  const proto = Object.getPrototypeOf(el)
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
  await act(async () => {
    el.dispatchEvent(
      new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
    )
  })
}
const byText = (text: string) =>
  [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) as
    HTMLButtonElement | undefined
const click = async (el: Element | null | undefined) => {
  await act(async () => (el as HTMLElement).click())
}
const next = (label = 'Continue') => click(byText(label))
const radio = (text: string) =>
  [...container.querySelectorAll('label')]
    .find((l) => l.textContent?.includes(text))
    ?.querySelector('input') as HTMLInputElement
const date = () => container.querySelector('input[type="date"]') as HTMLInputElement
const sent = (fetchMock: ReturnType<typeof vi.fn>) =>
  JSON.parse(
    fetchMock.mock.calls.find((c) => (c[1] as { method?: string })?.method === 'POST')?.[1].body,
  ) as Record<string, unknown>

// 2026-12-18 is a Friday (event night), the 19th a Saturday (closed), the 20th a Sunday (none).
const FRIDAY = '2026-12-18'
const SATURDAY = '2026-12-19'
const SUNDAY = '2026-12-20'

afterEach(async () => {
  await act(async () => root?.unmount())
  container?.remove()
  vi.unstubAllGlobals()
  document.cookie = 'vd_session=; max-age=0'
})

describe('NightlifeBooking steps', () => {
  it('allows only one request while waiting for the booking receipt', async () => {
    document.cookie = 'vd_session=c'
    const send = vi.fn(() => new Promise<Response>(() => {}))
    vi.stubGlobal('fetch', send)
    await mount(bare)
    await next()
    const form = container.querySelector('form')!
    await act(async () => {
      for (let n = 0; n < 2; n++)
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(send.mock.calls).toHaveLength(1)
    expect(byText('Back')?.disabled).toBe(true)
  })

  it('starts on the night, with the step count', async () => {
    await mount(full)
    expect(container.textContent).toContain('Step 1 of 4')
    expect(date()).not.toBeNull()
    expect(container.querySelector('input[type="time"]')).not.toBeNull()
    expect(container.textContent).not.toContain('Table only')
  })

  it('has two steps for a venue with nothing to choose', async () => {
    document.cookie = 'vd_session=c'
    await mount(bare)
    expect(container.textContent).toContain('Step 1 of 2')
    await next()
    expect(container.textContent).toContain('Step 2 of 2')
    expect(container.textContent).toContain('Request a table')
  })

  it('tells the guest the venue entry and minimum charge on the last step, as paid at the venue', async () => {
    document.cookie = 'vd_session=c'
    await mount({ ...bare, entryPrice: 15, minimumCharge: 50 })
    expect(container.textContent).not.toContain('Minimum charge')
    await next()
    expect(container.textContent).toContain('Entry $15')
    expect(container.textContent).toContain('Minimum charge $50')
    expect(container.textContent).toContain('Paid at the venue, not part of this request.')
  })

  it('says nothing about entry or a minimum when the venue lists none', async () => {
    document.cookie = 'vd_session=c'
    await mount(bare)
    await next()
    expect(container.textContent).not.toContain('Entry $')
    expect(container.textContent).not.toContain('Paid at the venue, not part')
  })

  it('offers the smoking section only where the venue has one', async () => {
    await mount(full)
    await next()
    expect(container.textContent).not.toContain('Smoking section')
    await act(async () => root?.unmount())
    container.remove()
    await mount({ ...full, smokingSection: true })
    await next()
    expect(container.textContent).toContain('Smoking section')
  })

  it('goes forward and back', async () => {
    await mount(full)
    await next()
    expect(container.textContent).toContain('Step 2 of 4')
    await click(byText('Back'))
    expect(container.textContent).toContain('Step 1 of 4')
  })
})

describe('the event night', () => {
  it('takes the night picked on the calendar', async () => {
    await mount(full)
    const calendar = () => container.querySelector('[data-calendar]') as HTMLElement
    expect(calendar().dataset.single).toBe('true')
    await click(calendar())
    expect(date().value).toBe(FRIDAY)
    expect(calendar().dataset.calendar).toBe(FRIDAY)
    expect(container.textContent).toContain('Oriental Fridays')
  })

  it('shows the event on its date, with its kind', async () => {
    await mount(full)
    await setValue(date(), FRIDAY)
    expect(container.textContent).toContain('Oriental Fridays · Oriental night')
  })

  it('shows nothing on a night without an event, and still lets you continue', async () => {
    await mount(full)
    await setValue(date(), SUNDAY)
    expect(container.textContent).not.toContain('Oriental')
    await next()
    expect(container.textContent).toContain('Step 2 of 4')
  })

  it('blocks a closed night with a note', async () => {
    await mount(full)
    await setValue(date(), SATURDAY)
    expect(container.textContent).toContain('This venue is not taking bookings for this night.')
    await next()
    expect(container.textContent).toContain('Step 1 of 4')
  })
})

describe('the table and the package', () => {
  it('offers only the table types that seat the party', async () => {
    await mount(full)
    await setValue(
      container.querySelector('input[id$="-party"], select[id$="-party"]') as HTMLInputElement,
      '3',
    )
    await next()
    expect(radio('Lounge seating')).toBeTruthy()
    expect(radio('Bar seating')).toBeFalsy()
  })

  it('offers table only first and the packages valid for the night and party', async () => {
    await mount(full)
    await setValue(date(), SUNDAY)
    await next() // table
    await click(radio('Lounge seating'))
    await next() // packages
    expect(radio('Table only')).toBeTruthy()
    expect(radio('Prosecco for Two')).toBeTruthy()
    // Open Bar needs 2+ guests: party defaults to 2, so it is offered.
    expect(radio('Open Bar')).toBeTruthy()
    // Friday Special is only on the Friday event night, and this is a Sunday.
    expect(radio('Friday Special')).toBeFalsy()
  })

  it('totals a per-guest package by the party, plus the extra', async () => {
    await mount(full)
    await setValue(date(), SUNDAY)
    await next()
    await click(radio('Lounge seating'))
    await next()
    await click(radio('Open Bar'))
    expect(container.textContent).toContain('$90')
    await setValue(container.querySelector('select[id$="-extra"]') as HTMLSelectElement, 'cake')
    expect(container.textContent).toContain('$100')
    expect(container.textContent).toContain('Due at the venue')
  })
})

describe('sending', () => {
  const finish = async () => {
    await setValue(date(), SUNDAY)
    await next()
    await click(radio('Lounge seating'))
    await next()
    await click(radio('Open Bar'))
    await next()
  }

  it('sends the choices and never a price', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchMock)
    await mount(full)
    await finish()
    await setValue(
      container.querySelector('input[id$="-occasion"]') as HTMLInputElement,
      'Birthday',
    )
    await click(container.querySelector('input[id$="-rules"]'))
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    const body = sent(fetchMock)
    expect(body).toMatchObject({
      business: 9,
      packageId: 'open',
      tableType: 'lounge',
      occasion: 'Birthday',
      rulesAccepted: true,
    })
    expect(body).not.toHaveProperty('end')
    for (const key of ['total', 'price', 'guestAmount']) expect(body).not.toHaveProperty(key)
  })

  it('starts again from step one, empty, for another booking', async () => {
    const answer = { ok: true, reference: 'ABC123', status: 'pending', email: 'g@example.com' }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => answer }),
    )
    await mount(full)
    await finish()
    await click(container.querySelector('input[id$="-rules"]'))
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(container.textContent).toContain('ABC123')
    await click(byText('Make another booking'))
    expect(container.textContent).toContain('Step 1 of 4')
    expect(document.activeElement?.hasAttribute('data-step-heading')).toBe(true)
    expect(date().value).toBe(model.earliestDate)
    await setValue(date(), SUNDAY)
    await next()
    expect(radio('Lounge seating').checked).toBe(false)
  })

  it('asks for the rules tick when the venue has rules, and sends nothing without it', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    await mount(full)
    await finish()
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(container.textContent).toContain('Tick the box to confirm you have read the rules.')
    expect(fetchMock).not.toHaveBeenCalled()
    await click(container.querySelector('input[id$="-rules"]'))
    expect(container.textContent).not.toContain('Tick the box to confirm you have read the rules.')
  })

  it('does not ask for the tick when the venue has no rules', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchMock)
    await mount(bare)
    await next()
    expect(container.querySelector('input[id$="-rules"]')).toBeNull()
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(sent(fetchMock)).not.toHaveProperty('rulesAccepted')
  })
})

describe('arrival times', () => {
  const open: NightlifePublic = {
    ...bare,
    openingHours: [{ day: 'fri', opens: '22:00', closes: '03:00' }],
  }
  const time = () => container.querySelector('[id$="-time"]') as HTMLSelectElement
  afterEach(() => vi.useRealTimers())

  it('offers only the times the venue is open, moving to the nearest one', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW })
    await mount(open)
    await setValue(date(), FRIDAY)
    expect(time().tagName).toBe('SELECT')
    expect(time().value).toBe('22:00')
    expect(time().querySelector('optgroup')?.label).toBe('After midnight')
    expect([...time().options].at(-1)?.value).toBe('02:00')
  })

  it('asks for the time after the calendar', async () => {
    await mount(open)
    const calendar = container.querySelector('[data-calendar]')!
    const after = (el: Element) =>
      Boolean(calendar.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(after(date())).toBe(false)
    expect(after(time())).toBe(true)
  })

  it('does not continue on a night with no times', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW })
    await mount(open)
    await setValue(date(), SUNDAY)
    expect(container.textContent).toContain('No times left for this night.')
    await next()
    expect(container.textContent).toContain('Step 1 of 2')
  })

  it('lets the guest type a time when the venue lists no hours', async () => {
    await mount(bare)
    expect(time().tagName).toBe('INPUT')
  })
})

describe('late nights and refusals', () => {
  it('takes 01:00 as the small hours of the chosen night', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchMock)
    document.cookie = 'vd_session=c'
    await mount(bare)
    await setValue(date(), FRIDAY)
    await setValue(container.querySelector('input[type="time"]') as HTMLInputElement, '01:00')
    await next()
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    // Friday's night, 01:00 Beirut (UTC+2 in winter) on Saturday the 19th = 23:00 UTC on the 18th.
    expect(String(sent(fetchMock).start)).toBe('2026-12-18T23:00:00.000Z')
  })

  it('does not continue with an empty party', async () => {
    await mount(full)
    await setValue(container.querySelector('input[id$="-party"]') as HTMLInputElement, '')
    await next()
    expect(container.textContent).toContain('Step 1 of 4')
  })

  it('shows a server error for a field not on the current step', async () => {
    document.cookie = 'vd_session=c'
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ errors: { phone: 'Phone number looks wrong.' } }),
      }),
    )
    await mount(bare)
    await next()
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(container.textContent).toContain('Phone number looks wrong.')
  })
})

describe('the confirmation', () => {
  it('shows the estimated total the server returned, due at the venue', async () => {
    document.cookie = 'vd_session=c'
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({
          ok: true,
          reference: 'ABCD1234',
          status: 'pending',
          email: 'a@b.c',
          price: { total: 90, currency: 'USD' },
        }),
      }),
    )
    await mount(bare)
    await next()
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(container.textContent).toContain('ABCD1234')
    expect(container.textContent).toContain('$90')
    expect(container.textContent).toContain('Due at the venue')
  })
})

describe('accessibility', () => {
  it('names the package list, and says why Continue is off on the table step', async () => {
    await mount(full)
    await next()
    expect(container.querySelector('[role="radiogroup"]')?.getAttribute('aria-label')).toBeTruthy()
    const button = byText('Continue')!
    expect(button.disabled).toBe(true)
    expect(button.getAttribute('aria-describedby')).toBeTruthy()
    expect(
      document.getElementById(button.getAttribute('aria-describedby')!)?.textContent?.length,
    ).toBeGreaterThan(0)
  })

  it('moves focus to the step heading when the step changes', async () => {
    await mount(full)
    await next()
    expect(document.activeElement?.getAttribute('data-step-heading')).not.toBeNull()
  })

  it('takes no focus when the page opens, so a link to #reviews stays there', async () => {
    container = document.createElement('div')
    document.body.append(container)
    await act(async () => {
      root = createRoot(container)
      root.render(
        <StrictMode>
          <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
            <NightlifeBooking businessId={9} model={model} locale="en" nightlife={full} />
          </NextIntlClientProvider>
        </StrictMode>,
      )
    })
    expect(document.activeElement).toBe(document.body)
  })

  it('ties the rules error to its checkbox', async () => {
    await mount(full)
    await setValue(date(), SUNDAY)
    await next()
    await click(radio('Lounge seating'))
    await next()
    await next()
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    const box = container.querySelector('input[id$="-rules"]')!
    expect(box.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(box.getAttribute('aria-describedby')!)?.textContent).toContain(
      'Tick the box',
    )
  })
})
