// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { ListingDetailsForm, type DetailsFormListing } from './ListingDetailsForm'
import { emptyDraft } from '../../lib/partner-listing-edit'

/**
 * The contact fields (22 December 2026): phone, WhatsApp, email, Instagram and
 * Facebook stay open for every service; the other five social networks are
 * folded away, and open on their own when one holds a value.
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

async function mount(contact: Record<string, string> = {}) {
  const listing: DetailsFormListing = {
    id: 7,
    name: 'Hotel 5 Star',
    kinds: { hotel: true, getaway: false, seating: false },
    descriptionEditable: true,
    requiredName: null,
    initial: { ...emptyDraft(), contact: { ...emptyDraft().contact, ...contact } },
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

const folded = () => container.querySelector('details:has(input[id$="contact-tiktok"])')
const openLabels = () =>
  [...container.querySelectorAll('input[id*="-contact-"]')]
    .filter((el) => !el.closest('details:has(input[id$="contact-tiktok"])'))
    .map((el) => el.id.replace(/.*-contact-/, ''))

describe('contact fields', () => {
  it('keeps five fields open and folds the other social networks', async () => {
    await mount()
    expect(openLabels()).toEqual(['phone', 'whatsapp', 'email', 'instagram', 'facebook'])
    const group = folded() as HTMLDetailsElement
    expect(group).not.toBeNull()
    expect(group.open).toBe(false)
    expect(group.querySelector('summary')?.textContent).toBe('More social networks')
    expect(
      [...group.querySelectorAll('input')].map((el) => el.id.replace(/.*-contact-/, '')),
    ).toEqual(['tiktok', 'snapchat', 'youtube', 'x', 'linkedin'])
  })

  it('opens the folded group when one of them already holds a value', async () => {
    await mount({ youtube: 'https://youtube.com/@hotel' })
    expect((folded() as HTMLDetailsElement).open).toBe(true)
  })
})
