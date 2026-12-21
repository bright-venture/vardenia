// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createTranslator, NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import type { Locale } from '@vardenia/i18n'
import type { PublicBrand } from '../../lib/brands'
import { BrandPageView } from './BrandPageView'

vi.mock('next-intl/server', () => ({
  getTranslations: async ({
    locale,
    namespace,
  }: {
    locale: Locale
    namespace: 'brandPage' | 'nav'
  }) => createTranslator({ locale, messages: getMessages(locale), namespace }),
}))

const brand: PublicBrand = {
  kind: 'food-and-beverage',
  name: 'Café Nour',
  slug: 'cafe-nour',
  logo: null,
  description: 'Coffee since 1990.',
  branches: [
    {
      id: 1,
      name: 'Café Nour Hamra',
      slug: 'cafe-nour-hamra',
      address: 'Hamra Street',
      region: 'beirut',
      town: 'Beirut',
      townAr: null,
      mapUrl: null,
      location: null,
      openingHours: [],
      bookingEnabled: true,
    },
    {
      id: 2,
      name: 'Café Nour Jounieh',
      slug: 'cafe-nour-jounieh',
      address: null,
      region: null,
      town: null,
      townAr: null,
      mapUrl: null,
      location: null,
      openingHours: [],
      bookingEnabled: false,
    },
  ],
}

const render = async (locale: Locale) => {
  const view = await BrandPageView({ brand, locale })
  const root = document.createElement('div')
  root.innerHTML = renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={getMessages(locale)} timeZone="Asia/Beirut">
      {view}
    </NextIntlClientProvider>,
  )
  return root
}

describe('BrandPageView', () => {
  for (const locale of ['en', 'ar'] as const) {
    it(`lists every branch with a link to its listing in ${locale}`, async () => {
      const root = await render(locale)
      expect(root.querySelectorAll('h1')).toHaveLength(1)
      expect(root.querySelector('h1')?.textContent).toBe('Café Nour')
      const data = Array.from(
        root.querySelectorAll('script[type="application/ld+json"]'),
        (script) => JSON.parse(script.textContent!),
      )
      expect(data.find((item) => item['@type'] === 'CollectionPage')).toMatchObject({
        inLanguage: locale,
      })
      const trail = data.find((item) => item['@type'] === 'BreadcrumbList')
      expect(trail.itemListElement.map((item: { name: string }) => item.name)).toEqual(
        Array.from(root.querySelectorAll('nav li'), (li) =>
          li.textContent!.replace('/', '').trim(),
        ),
      )
      const hrefs = [...root.querySelectorAll('ul a')].map((a) => a.getAttribute('href'))
      // Each branch name, plus "Book a table" for the one that takes bookings,
      // opening on that branch's own form (11 December 2026).
      expect(hrefs).toHaveLength(3)
      expect(hrefs[0]).toMatch(/\/directory\/cafe-nour-hamra$/)
      expect(hrefs[1]).toMatch(/\/directory\/cafe-nour-hamra#book$/)
      expect(hrefs[2]).toMatch(/\/directory\/cafe-nour-jounieh$/)
    })
  }

  it('offers a table only at the branch that takes them, and shows the address', async () => {
    const root = await render('en')
    const items = root.querySelectorAll('ul > li')
    expect(items[0]!.textContent).toContain('Book a table')
    expect(items[0]!.textContent).toContain('Hamra Street')
    expect(items[1]!.textContent).not.toContain('Book a table')
  })

  it('words a hotel group for stays', async () => {
    const root = document.createElement('div')
    root.innerHTML = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
        {await BrandPageView({ brand: { ...brand, kind: 'hospitality' }, locale: 'en' })}
      </NextIntlClientProvider>,
    )
    expect(root.textContent).toContain('Hotel group')
    expect(root.textContent).toContain('Check availability')
    expect(root.textContent).not.toContain('Book a table')
  })
})
