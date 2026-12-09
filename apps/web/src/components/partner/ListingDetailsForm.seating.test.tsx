// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { ListingDetailsForm, type DetailsFormListing } from './ListingDetailsForm'
import { emptyDraft } from '../../lib/partner-listing-edit'

/**
 * Restaurant booking (4 December 2026, plan Task 4): a restaurant has no
 * capacity, so the partner form no longer asks how many tables an area has.
 * The area itself (indoor or outdoor, smoking, its name) is still edited.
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

async function mount() {
  const listing: DetailsFormListing = {
    id: 7,
    name: 'Em Sherif',
    kinds: { hotel: false, getaway: false, seating: true },
    descriptionEditable: true,
    requiredName: null,
    initial: {
      ...emptyDraft(),
      seatingAreas: [
        {
          key: 'a',
          id: 'area-1',
          setting: 'outdoor',
          smoking: true,
          tables: '6',
          label: 'Terrace',
        },
      ],
    },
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

describe('the seating areas of the partner listing form', () => {
  it('shows the area but no number of tables', async () => {
    await mount()
    expect(container.querySelector('[id="listing-7-area-a-setting"]')).not.toBeNull()
    expect(container.querySelector('[id="listing-7-area-a-label"]')).not.toBeNull()
    expect(container.querySelector('[id="listing-7-area-a-tables"]')).toBeNull()
    const english = getMessages('en') as { partnerDetails: { tables: string } }
    const labels = [...container.querySelectorAll('label')].map((l) => l.textContent?.trim())
    expect(labels).not.toContain(english.partnerDetails.tables)
    expect(container.textContent).not.toMatch(/number of tables/i)
  })
})
