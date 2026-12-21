import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { LOCALES } from '@vardenia/i18n'
import WeddingsPage, { generateMetadata } from './(frontend)/[locale]/weddings/page'

vi.mock('payload', () => ({ getPayload: vi.fn() }))
vi.mock('../payload.config', () => ({ default: {} }))
vi.mock('../lib/hidden-pages', () => ({ notFoundIfHidden: vi.fn() }))
vi.mock('../lib/session', () => ({ currentCustomer: async () => null }))
vi.mock('../components/editorial/PageHero', () => ({ PageHero: () => null }))
vi.mock('../components/WeddingRequestForm', () => ({ WeddingRequestForm: () => null }))
vi.mock('../i18n/routing', () => ({ Link: () => null }))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
  setRequestLocale: vi.fn(),
}))

it.each(LOCALES)('matches Weddings markup to the public %s metadata', async (locale) => {
  const args = { params: Promise.resolve({ locale }) }
  const meta = await generateMetadata(args)
  const html = renderToStaticMarkup(await WeddingsPage(args))
  const json = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)?.[1]
  expect(json).toBeDefined()
  const page = JSON.parse(json!)
  expect(page).toMatchObject({
    '@type': 'WebPage',
    inLanguage: locale,
    name: meta.title,
    description: meta.description,
  })
  expect(new URL(page.url).pathname).toBe(meta.alternates?.canonical)
})
