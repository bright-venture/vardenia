// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { CancelBookingButton } from './CancelBookingButton'

/**
 * The guest's cancel button and a restaurant's cancellation notice (Task 7,
 * B10): hidden inside the notice, and the guard's refusal, should the notice
 * pass while the page is open, is shown as the rule in the page's language.
 */

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../i18n/routing', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

let root: Root | undefined
let container: HTMLDivElement

async function mount(
  props: { mayCancel?: boolean; status?: 'pending' | 'confirmed' },
  locale = 'en',
) {
  container = document.createElement('div')
  document.body.append(container)
  await act(async () => {
    root = createRoot(container)
    root.render(
      <NextIntlClientProvider
        locale={locale}
        messages={getMessages(locale as 'en')}
        timeZone="Asia/Beirut"
      >
        <CancelBookingButton
          id={9}
          status={props.status ?? 'confirmed'}
          ended={false}
          {...(props.mayCancel !== undefined ? { mayCancel: props.mayCancel } : {})}
        />
      </NextIntlClientProvider>,
    )
  })
}

afterEach(() => {
  act(() => root?.unmount())
  container?.remove()
  vi.unstubAllGlobals()
})

const buttons = () => [...container.querySelectorAll('button')]

describe('CancelBookingButton and the cancellation notice', () => {
  it('shows the button when the rule allows it, and by default', async () => {
    await mount({ mayCancel: true })
    expect(buttons()).toHaveLength(1)
    act(() => root?.unmount())
    container.remove()
    await mount({})
    expect(buttons()).toHaveLength(1)
  })

  it('shows nothing inside the notice', async () => {
    await mount({ mayCancel: false })
    expect(container.innerHTML).toBe('')
  })

  it('shows the rule when the server refuses for the notice', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              errors: [
                { message: 'English server text', data: { code: 'cancel-notice', hours: 2 } },
              ],
            }),
            { status: 403 },
          ),
      ),
    )
    await mount({ mayCancel: true }, 'fr')
    await act(async () => buttons()[0]!.click())
    await act(async () => buttons()[0]!.click())
    const alert = container.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('Annulation gratuite')
    expect(alert?.textContent).not.toContain('English server text')
  })

  // Task 12b: a hotel or guest-house refusal is worded for the property.
  it('shows the stay rule when the server refuses a stay for the notice', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              errors: [
                {
                  message: 'English server text',
                  data: { code: 'cancel-notice', hours: 24, wording: 'stay' },
                },
              ],
            }),
            { status: 403 },
          ),
      ),
    )
    await mount({ mayCancel: true })
    await act(async () => buttons()[0]!.click())
    await act(async () => buttons()[0]!.click())
    const alert = container.querySelector('[role="alert"]')?.textContent ?? ''
    expect(alert).toContain('24 hours before check-in')
    expect(alert).toContain('contact the property')
    expect(alert).not.toMatch(/restaurant/i)
  })

  it('shows the server message for any other refusal', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ errors: [{ message: 'Something else' }] }), {
            status: 400,
          }),
      ),
    )
    await mount({ mayCancel: true })
    await act(async () => buttons()[0]!.click())
    await act(async () => buttons()[0]!.click())
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Something else')
  })
})
