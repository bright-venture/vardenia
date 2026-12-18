// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { renderToReadableStream } from 'react-dom/server'
import type { ReactNode } from 'react'
import { createTranslator, NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { LOCALES, dirFor, type Locale } from '@vardenia/i18n'
import { contentPage } from '../lib/pages'
import { ContentPageView } from './ContentPage'

async function renderPage(view: ReactNode) {
  const stream = await renderToReadableStream(view)
  await stream.allReady
  return new Response(stream).text()
}

vi.mock('../lib/hidden-pages', () => ({ hiddenPages: async () => [] }))
vi.mock('next/font/google', () => ({ Caveat: () => ({ variable: 'test-handwriting' }) }))

vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale, namespace }: { locale: Locale; namespace?: 'websitePhotos' }) =>
    createTranslator({ locale, messages: getMessages(locale), namespace }),
}))

for (const locale of LOCALES) {
  describe(`standing-page composition in ${locale}`, () => {
    for (const slug of ['about', 'contact', 'faq', 'add-your-business'] as const) {
      it(`preserves the ${slug} sections and offers a next step after reading`, async () => {
        const page = contentPage(slug, locale)!
        const view = await ContentPageView({ page, slug, locale })
        const root = document.createElement('div')
        root.dir = dirFor(locale)
        root.innerHTML = await renderPage(
          <NextIntlClientProvider
            locale={locale}
            messages={getMessages(locale)}
            timeZone="Asia/Beirut"
          >
            {view}
          </NextIntlClientProvider>,
        )
        expect(root.querySelectorAll('h1')).toHaveLength(1)
        expect(root.querySelectorAll('.vd-reading-index > a')).toHaveLength(page.sections.length)
        page.sections.forEach((section, i) => {
          expect(root.querySelector(`#story-${i} h2`)?.textContent).toBe(section.heading)
        })
        expect(root.querySelectorAll('.vd-story-next > a')).toHaveLength(
          slug === 'add-your-business' ? 3 : 2,
        )
        if (slug === 'add-your-business') {
          expect(root.querySelector('.vd-story-next a[href$="/magazine-places"]')).toBeTruthy()
          const opening = root.querySelector('.vd-business-chapters')
          expect(opening?.querySelector('a[href$="/magazine-places"]')).toBeTruthy()
          const compare = opening?.querySelector('a[href^="#"]')
          expect(compare?.textContent?.trim()).toBe(getMessages(locale).nav.compareLevels)
          const chapter = compare?.getAttribute('href')
          const levels = page.sections.find(({ id }) => id === 'listing-levels')
          expect(levels?.heading).toBeTruthy()
          expect(chapter && root.querySelector(chapter)?.querySelector('h2')?.textContent).toBe(
            levels?.heading,
          )
        }
        const actions = [...root.querySelectorAll('.vd-story-next a')].map((link) =>
          link.getAttribute('href'),
        )
        if (slug === 'add-your-business') {
          expect(actions[0]?.endsWith('/magazine-places')).toBe(true)
        }
        expect(
          actions.some((href) =>
            href?.endsWith(['about', 'contact', 'faq'].includes(slug) ? '/directory' : '/contact'),
          ),
        ).toBe(true)
        if (slug === 'faq') {
          expect(root.querySelectorAll('details')).toHaveLength(page.sections.length)
          expect(root.querySelectorAll('details[open]')).toHaveLength(1)
        }
      })
    }
  })
}

/**
 * A page hidden from the admin's Settings page (lib/hidden-pages) is never
 * linked to from the foot of another standing page.
 */
describe('standing pages and the pages an admin has hidden', () => {
  const links = async (
    slug: 'about' | 'faq' | 'add-your-business',
    hidden: ('faq' | 'about' | 'contact')[],
  ) => {
    const view = await ContentPageView({
      page: contentPage(slug, 'en')!,
      slug,
      locale: 'en',
      hidden,
    })
    const root = document.createElement('div')
    root.innerHTML = await renderPage(
      <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
        {view}
      </NextIntlClientProvider>,
    )
    return [...root.querySelectorAll('.vd-story-next a')].map((a) => a.getAttribute('href'))
  }

  it('leaves out the link to a hidden page', async () => {
    expect((await links('about', [])).some((href) => href?.endsWith('/faq'))).toBe(true)
    expect((await links('about', ['faq'])).some((href) => href?.endsWith('/faq'))).toBe(false)
  })

  it('sends readers to the directory when Contact is hidden', async () => {
    const hrefs = await links('add-your-business', ['contact'])
    expect(hrefs.some((href) => href?.endsWith('/contact'))).toBe(false)
    expect(hrefs.some((href) => href?.endsWith('/directory'))).toBe(true)
  })
})
