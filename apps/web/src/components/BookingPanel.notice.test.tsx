// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTranslator, NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { BookingPanel } from './BookingPanel'

/**
 * The cancellation notice under the booking box (Task 7; Task 12b): a
 * restaurant as before, a hotel (with or without room types) and a guest
 * house worded as a stay, and nothing for any other kind of place or without
 * a notice.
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

const nights = (notice: unknown) => ({
  enabled: true,
  minDurationMinutes: 1440,
  maxDurationMinutes: 1440 * 7,
  cancellationNoticeHours: notice,
})
const sitting = (notice: unknown) => ({ enabled: true, cancellationNoticeHours: notice })

const render = async (props: Partial<Parameters<typeof BookingPanel>[0]>) => {
  const view = await BookingPanel({
    businessId: 1,
    rules: sitting(null) as never,
    locale: 'en',
    venue: 'Somewhere',
    ...props,
  })
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
      {view}
    </NextIntlClientProvider>,
  )
}

const STAY_LINE = 'You can cancel online until 24 hours before check-in'

describe('BookingPanel and the cancellation notice', () => {
  it('states a restaurant notice as before', async () => {
    const html = await render({
      rules: sitting(2) as never,
      restaurant: true,
      subcategories: ['restaurants'],
    })
    expect(html).toContain('Free cancellation until 2 hours before your booking')
  })

  it('tells a nightlife guest to call the venue, not the restaurant', async () => {
    const html = await render({
      rules: sitting(2) as never,
      restaurant: true,
      subcategories: ['nightlife'],
    })
    expect(html).toContain('Free cancellation until 2 hours before your booking')
    expect(html).toContain('please call the venue')
    expect(html).not.toMatch(/call the restaurant/)
  })

  it('states a guest-house notice, worded as a stay', async () => {
    const html = await render({ rules: nights(24) as never, subcategories: ['getaways'] })
    expect(html).toContain(STAY_LINE)
    expect(html).not.toMatch(/call the restaurant/)
  })

  it('states a hotel notice beside the rooms link when rooms are booked on the page', async () => {
    const html = await render({
      rules: nights(24) as never,
      subcategories: ['hotels'],
      roomsOnPage: true,
    })
    expect(html).toContain(STAY_LINE)
  })

  it('states nothing for a hotel without a notice, as before', async () => {
    for (const notice of [0, null]) {
      const html = await render({
        rules: nights(notice) as never,
        subcategories: ['hotels'],
        roomsOnPage: true,
      })
      expect(html).not.toContain('cancel online')
    }
  })

  it('states nothing for any other kind of place', async () => {
    const html = await render({ rules: sitting(24) as never, subcategories: ['guided-tours'] })
    expect(html).not.toContain('cancel online')
    expect(html).not.toContain('Free cancellation')
  })
})
