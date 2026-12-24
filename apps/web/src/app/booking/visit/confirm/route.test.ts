import { beforeEach, describe, expect, it, vi } from 'vitest'

const limiter = vi.hoisted(() => ({ calls: [] as { limit: number; options: unknown }[] }))
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock('payload', () => ({ getPayload: vi.fn() }))
vi.mock('../../../../payload.config', () => ({ default: {} }))
vi.mock('../../../../lib/rate-limit', () => ({
  RATE_LIMIT: { WRITE_PER_WINDOW: 20 },
  withRateLimit: (
    handler: (request: Request) => Promise<Response>,
    limit: number,
    options: unknown,
  ) => {
    limiter.calls.push({ limit, options })
    return handler
  },
}))
vi.mock('../../../../lib/report', () => ({ reportError: vi.fn(async () => {}) }))
vi.mock('../../../../lib/visit-confirmation', () => ({ confirmVisit: vi.fn() }))

const { POST } = await import('./route')
const { getPayload } = await import('payload')
const { confirmVisit } = await import('../../../../lib/visit-confirmation')

const post = async (body: unknown) => {
  const response = await (POST as unknown as (request: Request) => Promise<Response>)(
    new Request('http://x/booking/visit/confirm', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )
  return {
    status: response.status,
    cache: response.headers.get('cache-control'),
    body: (await response.json()) as Record<string, unknown>,
  }
}

const signedInAs = (user: unknown) =>
  vi.mocked(getPayload).mockResolvedValue({ auth: vi.fn(async () => ({ user })) } as never)

beforeEach(() => {
  vi.mocked(confirmVisit).mockReset()
  signedInAs({ id: 5, collection: 'customers' })
})

describe('POST /booking/visit/confirm', () => {
  it('is rate limited per account under its own action key', () => {
    expect(limiter.calls).toEqual([
      { limit: 20, options: { action: 'visit-confirm', perAccount: true } },
    ])
  })

  it('is 401 without a session and calls nothing', async () => {
    signedInAs(null)
    const result = await post({ token: 'abc' })
    expect(result.status).toBe(401)
    expect(result.cache).toBe('no-store')
    expect(confirmVisit).not.toHaveBeenCalled()
  })

  it('is 401 for a staff or owner session', async () => {
    signedInAs({ id: 1, collection: 'users' })
    expect((await post({ token: 'abc' })).status).toBe(401)
    expect(confirmVisit).not.toHaveBeenCalled()
  })

  it('is 400 for a bad body or no token', async () => {
    expect((await post('not json')).status).toBe(400)
    expect((await post({})).status).toBe(400)
    expect((await post({ token: 7 })).status).toBe(400)
  })

  it('passes the session customer, never one named in the body', async () => {
    vi.mocked(confirmVisit).mockResolvedValue({
      ok: true,
      amount: 40,
      businessName: 'Beit',
      fixedBill: false,
      billChange: null,
      already: false,
    })
    const result = await post({ token: 'abc', customerId: 99 })
    expect(result.status).toBe(200)
    expect(result.body).toEqual({
      ok: true,
      amount: 40,
      businessName: 'Beit',
      already: false,
      fixedBill: false,
      billChange: null,
    })
    expect(vi.mocked(confirmVisit).mock.calls[0]?.[0]).toMatchObject({
      token: 'abc',
      customerId: 5,
    })
  })

  it.each([
    ['invalid', 400],
    ['not-yours', 403],
    ['stale', 409],
    ['not-awaiting', 409],
    ['error', 500],
  ] as const)('maps %s to %i', async (code, status) => {
    vi.mocked(confirmVisit).mockResolvedValue({ ok: false, code })
    const result = await post({ token: 'abc' })
    expect(result.status).toBe(status)
    expect(result.body).toEqual({ ok: false, code })
  })

  it('is 500 when the service throws', async () => {
    vi.mocked(confirmVisit).mockRejectedValue(new Error('db'))
    expect((await post({ token: 'abc' })).status).toBe(500)
  })
})
