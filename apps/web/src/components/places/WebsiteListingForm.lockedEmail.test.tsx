// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { expect, it, vi } from 'vitest'
import { WebsiteListingForm } from './WebsiteListingForm'

/**
 * A partner adding another place from their own account (18 December 2026):
 * the owner's email is theirs, shown and not editable. A visitor types it.
 */
vi.mock('qrcode', () => ({ default: { toDataURL: async () => 'data:image/png;base64,AAAA' } }))

async function emailInput(lockedEmail?: string) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('requestAnimationFrame', () => 0)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
        <WebsiteListingForm
          locale="en"
          annualPrice={null}
          holdMinutes={30}
          {...(lockedEmail ? { lockedEmail } : {})}
        />
      </NextIntlClientProvider>,
    ),
  )
  const input = host.querySelector('input[type="email"]') as HTMLInputElement | null
  return { input, done: () => act(async () => root.unmount()) }
}

it('shows the partner their own email, filled in and read-only', async () => {
  const { input, done } = await emailInput('rita@example.com')
  expect(input?.value).toBe('rita@example.com')
  expect(input?.readOnly).toBe(true)
  await done()
})

it('leaves the email empty and editable for a visitor', async () => {
  const { input, done } = await emailInput()
  expect(input?.value).toBe('')
  expect(input?.readOnly).toBe(false)
  await done()
})
