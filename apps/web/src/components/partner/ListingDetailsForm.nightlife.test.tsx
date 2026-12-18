// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { ListingDetailsForm, type DetailsFormListing } from './ListingDetailsForm'
import { emptyDraft, type ListingKinds } from '../../lib/partner-listing-edit'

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

async function mount(kinds: ListingKinds) {
  const draft = emptyDraft()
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
    expect(container.textContent).not.toContain(english.partnerDetails.menuTitle)
  })

  it('is absent for a restaurant', async () => {
    await mount({ hotel: false, getaway: false, seating: true })
    expect(container.textContent).not.toContain('Tables, packages and rules')
    expect(container.textContent).not.toContain('House rules')
  })
})
