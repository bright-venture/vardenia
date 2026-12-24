// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ComponentProps, ReactNode } from 'react'
import Page from './page'
import StatementPage from './[id]/page'

const state = vi.hoisted(() => ({
  statements: [] as Record<string, unknown>[],
  listings: [{ canBook: true, restaurant: true, bookingEnabled: true }] as Record<
    string,
    unknown
  >[],
  hasStatements: false,
  month: null as Record<string, unknown> | null,
  redirected: null as string | null,
  signedIn: true,
}))
vi.mock('../../../../../../lib/session', () => ({
  currentOwner: async () => (state.signedIn ? { businessIds: [1] } : null),
  ownerListings: async () => state.listings,
}))
vi.mock('../../../../../../lib/owner-statements', () => ({
  ownerStatements: async () => state.statements,
  ownerStatement: async () => state.statements[0],
  ownerHasStatements: async () => state.hasStatements,
}))
vi.mock('../../../../../../lib/owner-month', () => ({
  ownerMonthSoFar: async () => state.month,
}))
vi.mock('../../../../../../i18n/routing', () => ({
  Link: ({
    href,
    ...props
  }: Omit<ComponentProps<'a'>, 'href'> & {
    href: string | { pathname: string; query: Record<string, string> }
  }) => (
    <a
      {...props}
      href={typeof href === 'string' ? href : `${href.pathname}?${new URLSearchParams(href.query)}`}
    />
  ),
  redirect: ({ href }: { href: string }) => {
    state.redirected = href
    throw new Error('NEXT_REDIRECT')
  },
}))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
  setRequestLocale: () => {},
}))
vi.mock('../../../../../../components/editorial/PageHero', () => ({
  PageHero: ({ children }: { children?: ReactNode }) => <>{children}</>,
}))
vi.mock('../../../../../../lib/statement-format', () => ({
  STATE_KEY: {
    open: 'statementStateOpen',
    void: 'statementStateVoid',
    paid: 'statementStatePaid',
    overdue: 'statementStateOverdue',
  },
  dayLabel: (date: string) => date,
  money: (value: number) => `$${value}`,
  monthLabel: (period: string) => period,
}))

async function render() {
  const container = document.createElement('div')
  container.innerHTML = renderToStaticMarkup(
    await Page({ params: Promise.resolve({ locale: 'en' }) }),
  )
  return container
}

describe('partner statement states', () => {
  it('shows the existing first-statement explanation without an empty table', async () => {
    state.statements = []
    const container = await render()
    expect(container.textContent).toContain('statementsNone')
    expect(container.querySelector('table')).toBeNull()
  })

  it('contains wide statements in a labelled keyboard-accessible region', async () => {
    state.statements = [
      {
        id: 7,
        period: '2026-10',
        venue: 'A long venue name',
        number: 'INV-2026-00007',
        total: 1234,
        state: 'paid',
      },
    ]
    const container = await render()
    const region = container.querySelector('[role="region"]')!
    expect(region.getAttribute('aria-label')).toBe('tabStatements')
    expect(region.getAttribute('tabindex')).toBe('0')
    expect(region.className).toContain('overflow-x-auto')
    expect(region.querySelectorAll('th[scope="col"]')).toHaveLength(4)
    expect(region.querySelector('caption')?.textContent).toBe('tabStatements')
    expect(region.querySelector('a')?.getAttribute('href')).toBe('/partner/statements/7')
    expect(region.textContent).toContain('$1234')
    expect(region.textContent).toContain('statementStatePaid')
  })

  // Tabs by kind of place (15 December 2026): the booking switch never hides it.
  it('stays for a restaurant with booking off', async () => {
    state.listings = [{ canBook: true, restaurant: true, bookingEnabled: false }]
    state.redirected = null
    state.statements = []
    const container = await render()
    expect(state.redirected).toBeNull()
    expect(container.textContent).toContain('statementsNone')
  })

  it('sends a place that can never book and has no statement to the Business profile', async () => {
    state.listings = [{ canBook: false, restaurant: false, bookingEnabled: false }]
    state.hasStatements = false
    state.redirected = null
    await expect(render()).rejects.toThrow('NEXT_REDIRECT')
    expect(state.redirected).toBe('/partner/listing')
  })

  it('stays for a place that can never book but has statements', async () => {
    state.listings = [{ canBook: false, restaurant: false, bookingEnabled: false }]
    state.hasStatements = true
    state.redirected = null
    await render()
    expect(state.redirected).toBeNull()
    state.listings = [{ canBook: true, restaurant: true, bookingEnabled: true }]
    state.hasStatements = false
  })

  it('shows this month so far, with commission, even before the first statement', async () => {
    state.statements = []
    state.month = {
      period: '2026-12',
      total: 2,
      awaitingAmount: 0,
      lines: [
        {
          id: '3',
          day: '2026-12-15',
          reference: '7SN2C6AN',
          guest: 'Kitty T.',
          base: 20,
          baseFrom: 'venue',
          rate: 10,
          amount: 2,
        },
      ],
    }
    const container = await render()
    const section = container.querySelector('[data-section="month-so-far"]')
    expect(section?.textContent).toContain('7SN2C6AN')
    expect(section?.textContent).toContain('Kitty T.')
    expect(section?.textContent).toContain('$20')
    expect(section?.textContent).toContain('$2')
    expect(container.textContent).toContain('statementsNone')
  })

  it('hides it when the venue has no commission rate', async () => {
    state.statements = []
    state.month = null
    const container = await render()
    expect(container.querySelector('[data-section="month-so-far"]')).toBeNull()
  })
})

describe('statement payment instructions', () => {
  it.each([
    ['paid', false],
    ['void', false],
    ['open', true],
    ['overdue', true],
  ] as const)('shows the right actions for a %s statement', async (status, due) => {
    state.statements = [
      { id: 7, period: '2026-10', number: 'INV-7', total: 123, state: status, lines: [] },
    ]
    const html = renderToStaticMarkup(
      await StatementPage({ params: Promise.resolve({ locale: 'en', id: '7' }) }),
    )
    expect(html.includes('statementHowToPay')).toBe(due)
    expect(html).toContain('/invoice/7')
  })
})

describe('the papers of one statement', () => {
  const base = {
    id: 7,
    period: '2026-12',
    venue: 'QA',
    number: 'VRD-2026-0002',
    total: 16,
    vatRate: 0,
    dueAt: '2027-01-08',
    disputeUntil: '2026-12-31',
    disputeClosed: false,
    paidAt: null,
    lines: [],
  }
  const open = async (over: Record<string, unknown>) => {
    state.statements = [{ ...base, ...over }]
    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(
      await StatementPage({ params: Promise.resolve({ locale: 'en', id: '7' }) }),
    )
    return container
  }

  it('offers the receipt and the payment date once paid, and says nothing about questions', async () => {
    const page = await open({ state: 'paid', paidAt: '2026-12-24' })
    expect(page.querySelector('a[href="/invoice/7/receipt"]')?.textContent).toBe('statementReceipt')
    expect(page.querySelector('a[href="/invoice/7"]')).not.toBeNull()
    expect(page.textContent).toContain('statementStatePaid · 2026-12-24')
    expect(page.textContent).not.toContain('statementDisputeClosed')
  })

  it('has no receipt before it is paid, and says so only once the time has really passed', async () => {
    const page = await open({ state: 'open' })
    expect(page.querySelector('a[href="/invoice/7/receipt"]')).toBeNull()
    expect(page.textContent).not.toContain('statementDisputeClosed')
    expect((await open({ state: 'open', disputeClosed: true })).textContent).toContain(
      'statementDisputeClosed',
    )
  })

  it('asks a signed-out owner to sign in and come back, instead of "not found"', async () => {
    state.signedIn = false
    const page = await open({ state: 'paid' })
    state.signedIn = true
    expect(page.querySelector('a')?.getAttribute('href')).toBe(
      '/partner/login?next=%2Fpartner%2Fstatements%2F7',
    )
    expect(page.textContent).not.toContain('VRD-2026-0002')
  })
})
