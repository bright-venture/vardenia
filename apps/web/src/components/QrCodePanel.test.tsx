import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { QrCodePanel } from './QrCodePanel'

vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))
vi.mock('../i18n/routing', () => ({
  getPathname: ({ locale, href }: { locale: string; href: string }) => '/' + locale + href,
}))

describe('partner QR panel', () => {
  const alternatives = [{ id: 9, name: 'Batroun' }]
  const render = async (code: string, includesQrCode: boolean, places = alternatives) =>
    renderToStaticMarkup(
      await QrCodePanel({
        listing: { code, includesQrCode },
        alternatives: places,
        locale: 'ar',
      }),
    )

  it('keeps the preview and both downloads on the selected code even after a downgrade', async () => {
    const html = await render('ABCD123', false)
    expect(html).toContain('src="/qr/ABCD123?size=25"')
    expect(html).toContain('href="/qr/ABCD123?format=svg&amp;download=1"')
    expect(html).toContain('href="/qr/ABCD123?format=png&amp;size=1024&amp;download=1"')
    expect(html).not.toMatch(/qrWebsiteOnly|Batroun/)
  })

  it('explains the website-only plan and switches places in the same language', async () => {
    const html = await render('', false)
    expect(html).toContain('qrWebsiteOnly')
    expect(html).toContain('action="/partner-data/place"')
    expect(html).toContain('value="/ar/partner/listing"')
    expect(html).toContain('value="9"')
    expect(html).toContain('Batroun')
    expect(html).not.toContain('/qr/')
  })

  it('offers help without a broken download or empty switcher if a code was expected', async () => {
    const html = await render('', true, [])
    expect(html).toContain('qrUnavailable')
    expect(html).not.toMatch(/<form|\/qr\//)
  })
})
