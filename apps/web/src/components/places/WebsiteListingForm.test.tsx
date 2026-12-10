// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from '@vardenia/i18n/messages'
import { expect, it, vi } from 'vitest'
import { WebsiteListingForm } from './WebsiteListingForm'

vi.mock('./website-model', async (importOriginal) => {
  const model = await importOriginal<typeof import('./website-model')>()
  return {
    ...model,
    initialWebsiteState: () => ({
      ...model.initialWebsiteState(),
      name: 'Harbour Café',
      governorate: 'beirut',
      city: 'beirut',
      address: 'Example Street',
      kind: 'cafes',
      payVardenia: 'whish',
      ownerName: 'Sami',
      ownerEmail: 'sami@example.com',
      ownerPhone: '+96170000000',
    }),
  }
})

vi.mock('./submit-client', () => ({
  postSubmission: async () => ({
    kind: 'ok',
    sessionToken: 'example',
    uploadUrl: 'https://example.test/upload',
  }),
}))

vi.mock('./flow-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./flow-client')>()),
  postStatus: async () => ({ kind: 'ok', logoReceived: true, heroReceived: true, live: true }),
  fetchTerms: async () => ({
    price: 150,
    currency: 'USD',
    termMonths: 12,
    websitePaymentHours: 72,
  }),
}))

vi.mock('qrcode', () => ({ default: { toDataURL: async () => 'data:image/png;base64,AAAA' } }))

it('keeps Photos and Price and terms aligned with the active step', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('requestAnimationFrame', () => 0)
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () =>
      root.render(
        <NextIntlClientProvider locale="en" messages={getMessages('en')} timeZone="Asia/Beirut">
          <WebsiteListingForm locale="en" annualPrice="$150 per year" holdMinutes={30} />
        </NextIntlClientProvider>,
      ),
    )
    for (const label of ['Your business', 'Where it is', 'Details', 'Your contact details']) {
      expect(host.querySelector('[aria-current="step"]')?.getAttribute('aria-label')).toBe(label)
      await act(async () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click())
    }
    expect(host.querySelector('[aria-current="step"]')?.getAttribute('aria-label')).toBe('Photos')
    const photos = host.querySelector('section[aria-labelledby="place-step-photos"]')!
    expect(photos.querySelectorAll('input[type="file"]')).toHaveLength(2)
    await act(async () => photos.querySelector<HTMLButtonElement>('button')!.click())
    expect(host.querySelector('[aria-current="step"]')?.getAttribute('aria-label')).toBe(
      'Price and terms',
    )
    expect(host.querySelector('[data-price]')?.textContent).toBe('$150 per year')
    expect(host.querySelector('input[name="acceptTerms"]')).toBeTruthy()
  } finally {
    await act(async () => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
