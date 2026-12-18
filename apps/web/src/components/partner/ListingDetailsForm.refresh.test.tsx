// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { ListingDetailsForm } from './ListingDetailsForm'
import { emptyDraft } from '../../lib/partner-listing-edit'

/** Task 13: after a saved edit, the owner's own pages are refreshed at once. */
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('../../i18n/routing', () => ({
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }),
}))

let root: Root | undefined
let container: HTMLDivElement
afterEach(() => {
  act(() => root?.unmount())
  container?.remove()
  vi.unstubAllGlobals()
  refresh.mockReset()
})

async function saveEdit(status: number) {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify({ doc: {}, errors: [] }), {
          status,
          headers: { 'content-type': 'application/json' },
        }),
    ),
  )
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    root = createRoot(container)
    root.render(
      <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
        <ListingDetailsForm
          listing={{
            id: 7,
            name: 'Em Sherif',
            kinds: { isRestaurant: true, isHotel: false, isGetaway: false } as never,
            descriptionEditable: true,
            requiredName: null,
            initial: { ...emptyDraft(), region: 'beirut', town: 'Beirut' },
          }}
          locale="en"
          dir="ltr"
          showName={false}
        />
      </NextIntlClientProvider>,
    )
  })
  const area = container.querySelector('textarea')!
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
    set.call(area, 'A new description')
    area.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}

describe('ListingDetailsForm refresh', () => {
  it('refreshes the router after a 200', async () => {
    await saveEdit(200)
    expect(refresh).toHaveBeenCalledTimes(1)
  })
  it('does not refresh when the save is refused', async () => {
    await saveEdit(400)
    expect(refresh).not.toHaveBeenCalled()
  })
})
