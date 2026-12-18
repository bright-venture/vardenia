import { describe, expect, it } from 'vitest'
import { createTranslator } from 'next-intl'
import { dirFor, LOCALES } from '@vardenia/i18n'
import { getMessages } from '@vardenia/i18n/messages'
import { GET } from '../app/not-found-404/route'

function keys(value: unknown, prefix = ''): string[] {
  if (!value || typeof value !== 'object') return [prefix]
  return Object.entries(value)
    .flatMap(([key, child]) => keys(child, prefix + '.' + key))
    .sort()
}

const english = getMessages('en')
const reference = keys(english)
describe.each(LOCALES)('interface and recovery in %s', (locale) => {
  const messages = getMessages(locale)
  const t = createTranslator({
    locale,
    messages,
    onError(error) {
      throw error
    },
  })
  it('has the same interface fields as English', () => {
    expect(keys(messages)).toEqual(reference)
    if (locale !== 'en') {
      expect(messages.magazinePlaces.upload.deadTitle).not.toBe(
        english.magazinePlaces.upload.deadTitle,
      )
      expect(messages.magazinePlaces.form.issuesLoading).not.toBe(
        english.magazinePlaces.form.issuesLoading,
      )
      expect(messages.partnerDetails.saved).not.toBe(english.partnerDetails.saved)
      expect(messages.journey.heroBody).not.toBe(english.journey.heroBody)
    }
  })
  it('uses the actual booking, reader and placement values', () => {
    expect(t('partner.photosStep.addFor', { name: 'Vardenia' })).toContain('Vardenia')
    expect(t('partnerRooms.summary', { rooms: 'ROOMS', sleeps: 'GUESTS' })).toContain('GUESTS')
    expect(t('magazineViewer.pageOf', { from: 'START', total: 'TOTAL' })).toContain('TOTAL')
    for (const downpaymentUnit of ['days', 'hours', 'minutes']) {
      for (const key of [
        'magazinePlaces.flow.payOnlyIf',
        'magazinePlaces.flow.payOnlyIfCash',
      ] as const) {
        const text = t(key, {
          percent: 25,
          downpayment: 'DEPOSIT',
          rest: 'BALANCE',
          downpaymentUnit,
          downpaymentDays: 1,
          downpaymentHours: 4,
          downpaymentMinutes: 30,
          balanceDays: 30,
        })
        expect(text).toContain('DEPOSIT')
        expect(text).toContain('BALANCE')
        expect(text).not.toContain('{')
      }
    }
  })
  it('returns a real 404 with a way back in the same language', async () => {
    const response = GET(new Request('https://example.test/not-found-404?locale=' + locale))
    const html = await response.text()
    expect(response.status).toBe(404)
    expect(html).toContain(`<html lang="${locale}" dir="${dirFor(locale)}">`)
    expect(html).toContain('content="noindex"')
    expect(html).toContain(`href="/${locale === 'en' ? '' : locale}"`)
  })
  it('retains the language when Next forwards the original missing path', async () => {
    const response = GET(new Request('https://example.test/' + locale + '/missing?locale=en'))
    expect(await response.text()).toContain(`<html lang="${locale}" dir="${dirFor(locale)}">`)
  })
})
