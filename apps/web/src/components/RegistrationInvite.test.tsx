import { Link } from '../i18n/routing'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { getMessages } from '@vardenia/i18n/messages'
import { NextIntlClientProvider } from 'next-intl'
import { RegistrationInvite, RegistrationProvider } from './RegistrationInvite'

vi.mock('../i18n/routing', () => ({ Link: 'a' }))
describe.each(['ar', 'en'] as const)('registration invitations in %s', (locale) => {
  const messages = getMessages(locale)
  const render = (paused: boolean, contact: boolean, faq: boolean) =>
    renderToStaticMarkup(
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Beirut">
        <RegistrationProvider value={{ paused, contact, faq }}>
          <RegistrationInvite>
            <Link href="/account/signup">Join</Link>
          </RegistrationInvite>
          <RegistrationInvite silent>Header invitation</RegistrationInvite>
        </RegistrationProvider>
      </NextIntlClientProvider>,
    )
  it('keeps the normal invitation when available', () =>
    expect(render(false, true, true)).toContain('/account/signup'))
  it('explains a pause and respects hidden help routes', () => {
    const text = render(true, true, true)
    expect(text).toContain(messages.account.signUpPaused)
    expect(text).not.toMatch(/signup|Header invitation/)
    expect(text).toContain('/contact')
    expect(render(true, false, true)).toContain('/faq')
    expect(render(true, false, false)).not.toContain('href=')
  })
})
