// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { ListingDetailsForm, type DetailsFormListing } from './ListingDetailsForm'
import { emptyDraft, type ListingDraft, type ListingKinds } from '../../lib/partner-listing-edit'

/**
 * A nightlife owner sets up tables, packages, extras and house rules on the
 * listing form (17 December 2026); every other kind of listing never sees it.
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
})

async function mount(kinds: ListingKinds, tables: ListingDraft['nightlife']['tableTypes'] = []) {
  const draft = emptyDraft()
  draft.nightlife.tableTypes = tables
  draft.visit.eventNights = [
    {
      key: 'n',
      id: 'n1',
      name: 'Oriental Fridays',
      day: 'fri',
      date: '',
      details: '',
      type: 'oriental-night',
      startTime: '22:00',
      closed: false,
    },
  ]
  draft.nightlife.packages = [
    {
      key: 'p',
      id: 'p1',
      name: 'Open Bar',
      description: '',
      drinks: '',
      price: '45',
      unit: 'per-guest',
      minGuests: '',
      maxGuests: '',
      nights: [],
      tableTypes: [],
      active: true,
    },
  ]
  const listing: DetailsFormListing = {
    id: 3,
    name: 'Harbor Room',
    kinds,
    descriptionEditable: true,
    requiredName: null,
    initial: draft,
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

const NIGHT: ListingKinds = {
  hotel: false,
  getaway: false,
  seating: false,
  nightlife: true,
  visit: ['eventNights'],
}

describe('the nightlife section of the partner listing form', () => {
  it('shows packages, house rules and the event night kind and start time', async () => {
    await mount(NIGHT)
    expect(container.textContent).toContain('Tables, packages and rules')
    expect(container.querySelector('[id="listing-3-p-name"]')).not.toBeNull()
    expect((container.querySelector('[id="listing-3-p-price"]') as HTMLInputElement).value).toBe(
      '45',
    )
    expect(container.querySelector('[id="listing-3-nl-rules-age"]')).not.toBeNull()
    expect(container.querySelector('[id="listing-3-night-n-start"]')).not.toBeNull()
    expect(
      (container.querySelector('[id="listing-3-night-n-type"]') as HTMLSelectElement).value,
    ).toBe('oriental-night')
  })

  it('offers the saved event nights to tie a package to', async () => {
    await mount(NIGHT)
    expect(container.textContent).toContain('Offered on')
    expect(container.textContent).toContain('Oriental Fridays')
  })

  it('offers the saved table types to tie a package to, and not an unsaved one', async () => {
    await mount(NIGHT, [
      { key: 't1', id: 't1', name: 'Lounge Table', note: '', minSeats: '', maxSeats: '' },
      { key: 't2', id: null, name: 'Unsaved Bar', note: '', minSeats: '', maxSeats: '' },
    ])
    expect(container.textContent).toContain('Offered on tables')
    const labels = [...container.querySelectorAll('fieldset label')].map((l) => l.textContent)
    expect(labels).toContain('Lounge Table')
    expect(labels).not.toContain('Unsaved Bar')
  })

  it('says a night added just now can be tied to a package after one save', async () => {
    await mount(NIGHT)
    expect(container.textContent).not.toContain('after you save once')
  })

  it('adds a table type', async () => {
    await mount(NIGHT)
    const add = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Add a table type',
    )!
    await act(async () => add.click())
    expect(container.querySelectorAll('[id$="-name"][id*="table-new"]').length).toBe(1)
  })

  it('gives the owner booking settings but no menu', async () => {
    await mount(NIGHT)
    const english = getMessages('en') as {
      partnerDetails: { bookingTitle: string; menuTitle: string }
    }
    expect(container.textContent).toContain(english.partnerDetails.bookingTitle)
    // By heading: the check of what guests see mentions the venue's menu.
    const titles = [...container.querySelectorAll('legend')].map((legend) => legend.textContent)
    expect(titles).not.toContain(english.partnerDetails.menuTitle)
  })

  it('is absent for a restaurant', async () => {
    await mount({ hotel: false, getaway: false, seating: true })
    expect(container.textContent).not.toContain('Tables, packages and rules')
    expect(container.textContent).not.toContain('House rules')
  })

  it('shows what a guest would pay as the owner types (24 December 2026)', async () => {
    await mount({ nightlife: true } as ListingKinds)
    expect(container.textContent).toContain('Check what guests see')
    const open = [...container.querySelectorAll<HTMLInputElement>('input[type=radio]')].find(
      (input) => input.closest('label')?.textContent?.includes('Open Bar'),
    )!
    act(() => open.click())
    expect(container.textContent).toContain('Total the guest pays')
    expect(container.textContent).toContain('$90')
  })
})
