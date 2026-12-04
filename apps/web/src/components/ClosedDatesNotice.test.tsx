import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { ClosedDatesNotice } from './ClosedDatesNotice'

const render = (periods: { startsOn: string; endsOn: string }[], locale: 'en' | 'ar' = 'en') =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} timeZone="Asia/Beirut" messages={getMessages(locale)}>
      <ClosedDatesNotice periods={periods} locale={locale} />
    </NextIntlClientProvider>,
  )

describe('ClosedDatesNotice', () => {
  it('renders nothing for an empty list', () => {
    expect(render([])).toBe('')
  })

  it('writes a range as 12-14 Aug in English', () => {
    const html = render([{ startsOn: '2026-08-12', endsOn: '2026-08-14' }])
    expect(html).toMatch(/12\s?[–-]\s?14 Aug/)
    expect(html).toContain('Closed on these dates')
  })

  it('writes a single day once', () => {
    const html = render([{ startsOn: '2026-08-12', endsOn: '2026-08-12' }])
    expect(html).toContain('12 Aug')
    expect(html).not.toMatch(/12 Aug.*12 Aug/)
  })

  it('writes dates in Arabic, and sets the heading in Arabic', () => {
    const html = render([{ startsOn: '2026-08-12', endsOn: '2026-08-14' }], 'ar')
    expect(html).toContain('آب')
    expect(html).not.toContain('Closed on these dates')
  })
})
