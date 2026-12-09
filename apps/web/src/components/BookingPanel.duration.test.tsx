// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTranslator, NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { BookingPanel } from './BookingPanel'

/**
 * The duration tag beside "Book a table" (restaurant booking B3, 9 December
 * 2026): the 2-hour hold or the open booking for a restaurant, nothing for any other place.
 */

vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: 'en', messages: getMessages('en'), namespace: namespace as never }),
}))
vi.mock('../i18n/routing', () => ({
  Link: ({ children }: { children: unknown }) => children,
  usePathname: () => '/directory/x',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

const render = async (props: Partial<Parameters<typeof BookingPanel>[0]>) => {
  const view = await BookingPanel({
    businessId: 1,
    rules: { enabled: true } as never,
    locale: 'en',
    venue: 'Somewhere',
    ...props,
  })
  const container = document.createElement('div')
  container.innerHTML = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
      {view}
    </NextIntlClientProvider>,
  )
  return container.querySelector('[data-duration-tag]')
}

describe('BookingPanel duration tag', () => {
  it('shows the 2-hour hold for a restaurant, the default hold', async () => {
    const tag = await render({ restaurant: true, subcategories: ['restaurants'] })
    expect(tag?.textContent).toBe('Table held for 2 hours')
    expect(tag?.getAttribute('title')).toBe('Your table is held for 2 hours.')
  })

  it('shows the open booking for a restaurant held until closing', async () => {
    const tag = await render({
      rules: { enabled: true, durationMode: 'open' } as never,
      restaurant: true,
      subcategories: ['restaurants'],
    })
    expect(tag?.getAttribute('data-duration-tag')).toBe('open')
    expect(tag?.textContent).toBe('Open booking, no time limit')
  })

  it('shows nothing for a place that is not a restaurant', async () => {
    expect(await render({ subcategories: ['cafes'] })).toBeNull()
  })
})
