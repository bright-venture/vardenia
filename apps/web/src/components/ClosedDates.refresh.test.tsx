// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { ClosedDates } from './ClosedDates'

/** Task 13: after a closure is saved or removed, the owner's pages refresh. */
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('../i18n/routing', () => ({ useRouter: () => ({ refresh }) }))

let root: Root | undefined
let container: HTMLDivElement
afterEach(() => {
  act(() => root?.unmount())
  container?.remove()
  vi.unstubAllGlobals()
  refresh.mockReset()
})

const mount = async () => {
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    root = createRoot(container)
    root.render(
      <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
        <ClosedDates
          closures={[{ id: 3, business: 7, label: '14 to 16 August', note: '', bookings: 0 }]}
          listings={[{ id: 7, name: 'Em Sherif' }]}
        />
      </NextIntlClientProvider>,
    )
  })
}
const remove = () =>
  act(async () => {
    const b = [...container.querySelectorAll('button')].find((x) =>
      /remove/i.test(x.textContent ?? ''),
    )
    b!.click()
  })

describe('ClosedDates', () => {
  it('refreshes the page after a closure is removed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 200 })),
    )
    await mount()
    await remove()
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('does not refresh when the removal is refused', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 403 })),
    )
    await mount()
    await remove()
    expect(refresh).not.toHaveBeenCalled()
  })
})
