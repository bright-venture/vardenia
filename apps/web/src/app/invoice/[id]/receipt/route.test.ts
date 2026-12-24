import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextRequest } from 'next/server'
import { GET as invoice } from '../route'
import { GET as receipt } from './route'

const state = vi.hoisted(() => ({
  statement: null as Record<string, unknown> | null,
  staff: false,
  user: null as Record<string, unknown> | null,
}))
vi.mock('payload', async (original) => ({
  ...(await original<typeof import('payload')>()),
  getPayload: async () => ({
    findByID: async () => state.statement,
    auth: async () => ({ user: state.user }),
  }),
}))
vi.mock('../../../../payload.config', () => ({ default: {} }))
vi.mock('../../../../lib/billing-auth', () => ({ isStaffRequest: async () => state.staff }))
vi.mock('../../../../lib/statement-guests', () => ({ statementGuestNames: async () => new Map() }))

const ask = (route: typeof receipt) =>
  route({ headers: new Headers() } as NextRequest, { params: Promise.resolve({ id: '2' }) })
const owner = (id: number) => ({ collection: 'business-users', businesses: [id] })

beforeEach(() => {
  state.staff = false
  state.user = owner(3)
  state.statement = {
    id: 2,
    number: 'VRD-2026-0002',
    period: '2026-12',
    status: 'paid',
    business: { id: 3, name: 'QA <Nightlife>' },
    lines: [],
    subtotal: 16,
    total: 16,
    paidAt: '2026-12-24T12:00:00.000Z',
    paymentMethod: 'whish',
    paymentReference: '236<b>',
  }
})

describe('the receipt', () => {
  it('says what was received, when, how and under which number', async () => {
    const html = await (await ask(receipt)).text()
    for (const text of [
      'Payment receipt',
      'QA &lt;Nightlife&gt;',
      '24 December 2026',
      'Whish',
      '236&lt;b&gt;',
      'VRD-2026-0002',
      '$16.00',
      'Commission, December 2026',
    ])
      expect(html).toContain(text)
  })

  it.each(['sent', 'void', 'draft'])('does not exist while the statement is %s', async (status) => {
    state.staff = true
    state.statement = { ...state.statement, status }
    expect((await ask(receipt)).status).toBe(404)
  })

  it('is not shown to another venue or to nobody, and is to staff', async () => {
    state.user = owner(4)
    expect((await ask(receipt)).status).toBe(404)
    state.user = null
    expect((await ask(receipt)).status).toBe(404)
    state.staff = true
    expect((await ask(receipt)).status).toBe(200)
  })
})

describe('the invoice', () => {
  it('stops asking for payment once paid', async () => {
    const html = await (await ask(invoice)).text()
    expect(html).toContain('Paid on 24 December 2026')
    expect(html).not.toContain('How to pay')
  })

  it('says how to pay while it is owed, and is hidden from another venue', async () => {
    state.statement = { ...state.statement, status: 'sent' }
    expect(await (await ask(invoice)).text()).toContain('How to pay')
    state.user = owner(4)
    expect((await ask(invoice)).status).toBe(404)
  })
})
