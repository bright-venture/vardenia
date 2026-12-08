// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ComponentProps } from 'react'

const findByID = vi.fn()
vi.mock('payload', () => ({ getPayload: vi.fn(async () => ({ findByID })) }))
vi.mock('../../../../../payload.config', () => ({ default: {} }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('notFound')
  },
}))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
  setRequestLocale: () => {},
}))
vi.mock('../../../../../i18n/routing', () => ({
  Link: (props: ComponentProps<'a'>) => <a {...props} />,
}))

const { default: VisitPage } = await import('./page')
const { attendanceToken } = await import('../../../../../lib/attendance')

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()
const token = attendanceToken(7)

async function render(search: Record<string, string> = {}) {
  const container = document.createElement('div')
  container.innerHTML = renderToStaticMarkup(
    await VisitPage({
      params: Promise.resolve({ locale: 'en', token }),
      searchParams: Promise.resolve(search),
    }),
  )
  return container
}

const booking = (extra: Record<string, unknown> = {}) => ({
  id: 7,
  status: 'no-show',
  start: daysAgo(3),
  end: daysAgo(3),
  business: 3,
  ...extra,
})

beforeEach(() => findByID.mockReset())

describe('/visit/[token] after the retirement of receipts', () => {
  it('still offers "I came" and "I did not come" for a no-show booking, posting to the answer route', async () => {
    findByID.mockImplementation(async (args?: { collection?: string }) =>
      args?.collection === 'bookings' ? booking() : { name: 'Cedar House' },
    )
    const page = await render({ answer: 'came' })
    const form = page.querySelector('form[action="/booking/attendance/answer"]')
    expect(form).not.toBeNull()
    expect(form!.querySelector('button[name="answer"][value="came"]')).not.toBeNull()
    expect(form!.querySelector('button[name="answer"][value="did-not-come"]')).not.toBeNull()
    expect(page.querySelector('form[action="/booking/receipt"]')).toBeNull()
  })

  it('shows no receipt form once the guest has said they came', async () => {
    findByID.mockImplementation(async (args?: { collection?: string }) =>
      args?.collection === 'bookings' ? booking({ guestAnswer: 'came' }) : { name: 'Cedar House' },
    )
    const page = await render({ done: 'recorded', answer: 'came' })
    expect(page.querySelector('h1')?.textContent).toBe('thanksCame')
    expect(page.querySelector('form[action="/booking/receipt"]')).toBeNull()
    expect(page.querySelector('input[type="file"]')).toBeNull()
    expect(page.textContent).not.toContain('receipt')
  })
})
