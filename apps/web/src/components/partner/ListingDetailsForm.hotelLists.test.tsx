// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { ListingDetailsForm, type DetailsFormListing } from './ListingDetailsForm'
import { emptyDraft } from '../../lib/partner-listing-edit'
import { amenitiesFor } from '@vardenia/core'

/**
 * A hotel's amenities and highlights (22 December 2026): Amenities keeps only
 * what Hotel facilities do not ask, and Property highlights drops the seven
 * that repeat another list, unless one is already saved.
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

async function mount(saved: { highlights?: string[] } = {}) {
  const listing: DetailsFormListing = {
    id: 7,
    name: 'Hotel 5 Star',
    kinds: { hotel: true, getaway: false, seating: false, amenities: amenitiesFor(['hotels']) },
    descriptionEditable: true,
    requiredName: null,
    initial: { ...emptyDraft(), propertyHighlights: saved.highlights ?? [] },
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

const labelsIn = (legend: string) => {
  const group = [...container.querySelectorAll('fieldset, [role="group"]')].find(
    (el) => el.querySelector('legend')?.textContent?.trim() === legend,
  )
  return [...(group?.querySelectorAll('label') ?? [])].map((l) => l.textContent?.trim())
}

describe('hotel amenities and highlights', () => {
  it('asks a hotel for the four amenities no facility covers', async () => {
    await mount()
    expect(labelsIn('Amenities')).toEqual([
      'Sea view',
      'Mountain view',
      'Valet parking',
      'Family friendly',
    ])
  })

  it('asks for the five highlights nothing else asks', async () => {
    await mount()
    expect(labelsIn('Property highlights')).toEqual([
      'Wellness',
      'City centre',
      'Romantic',
      'Business friendly',
      'Quiet location',
    ])
  })

  it('still shows a retired highlight the hotel already saved, so it can be turned off', async () => {
    await mount({ highlights: ['pool'] })
    expect(labelsIn('Property highlights')).toContain('Pool')
  })
})
