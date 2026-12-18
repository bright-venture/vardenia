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
vi.mock('../../../../lib/auth-email', () => ({ siteOrigin: () => 'https://site.test' }))
vi.mock('../../../../lib/visit-confirmation', () => ({ reportProblem: vi.fn() }))

const { POST } = await import('./route')
const { getPayload } = await import('payload')
const { reportProblem } = await import('../../../../lib/visit-confirmation')

const send = (body: BodyInit, type?: string) =>
  (POST as unknown as (request: Request) => Promise<Response>)(
    new Request('http://x/booking/visit/report', {
      method: 'POST',
      body,
      headers: type ? { 'content-type': type } : {},
    }),
  )
const json = async (body: unknown) => {
  const response = await send(
    typeof body === 'string' ? body : JSON.stringify(body),
    'application/json',
  )
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}
const signedInAs = (user: unknown) =>
  vi.mocked(getPayload).mockResolvedValue({ auth: vi.fn(async () => ({ user })) } as never)

beforeEach(() => {
  vi.mocked(reportProblem).mockReset()
  signedInAs(null)
})

describe('POST /booking/visit/report', () => {
  it('is rate limited under its own action key', () => {
    expect(limiter.calls).toEqual([
      { limit: 20, options: { action: 'visit-report', perAccount: true } },
    ])
  })

  it('is 400 for a bad body or no token', async () => {
    expect((await json('nope')).status).toBe(400)
    expect((await json({})).status).toBe(400)
    expect((await json({ token: 5 })).status).toBe(400)
    expect(reportProblem).not.toHaveBeenCalled()
  })

  it('accepts the emailed token with no session', async () => {
    vi.mocked(reportProblem).mockResolvedValue('recorded')
    const result = await json({ token: '7.abc' })
    expect(result).toEqual({ status: 200, body: { ok: true, outcome: 'recorded' } })
    expect(vi.mocked(reportProblem).mock.calls[0]?.[0]).toMatchObject({ token: '7.abc' })
    expect(vi.mocked(reportProblem).mock.calls[0]?.[0].customerId).toBeUndefined()
  })

  it('passes the session customer, never one named in the body', async () => {
    signedInAs({ id: 5, collection: 'customers' })
    vi.mocked(reportProblem).mockResolvedValue('recorded')
    await json({ token: 'a.b.c.d', customerId: 99 })
    expect(vi.mocked(reportProblem).mock.calls[0]?.[0]).toMatchObject({ customerId: 5 })
  })

  it('ignores a staff or owner session', async () => {
    signedInAs({ id: 1, collection: 'users' })
    vi.mocked(reportProblem).mockResolvedValue('not-found')
    await json({ token: 'a.b.c.d' })
    expect(vi.mocked(reportProblem).mock.calls[0]?.[0].customerId).toBeUndefined()
  })

  it('maps outcomes to statuses', async () => {
    for (const [outcome, status] of [
      ['already', 200],
      ['closed', 409],
      ['not-found', 404],
    ] as const) {
      vi.mocked(reportProblem).mockResolvedValue(outcome)
      expect((await json({ token: 'x' })).status).toBe(status)
    }
  })

  it('is 500 when the service throws', async () => {
    vi.mocked(reportProblem).mockRejectedValue(new Error('db'))
    expect((await json({ token: 'x' })).status).toBe(500)
  })

  it('passes the reason and the amount on, from JSON and from a form', async () => {
    vi.mocked(reportProblem).mockResolvedValue('recorded')
    await json({ token: 'x', reason: 'amount-differs', amount: 25.5 })
    expect(vi.mocked(reportProblem).mock.calls[0]?.[0]).toMatchObject({
      reason: 'amount-differs',
      amount: 25.5,
    })
    await send(
      new URLSearchParams({ token: 'x', locale: 'en', reason: 'amount-differs', amount: '30,5' }),
      'application/x-www-form-urlencoded',
    )
    expect(vi.mocked(reportProblem).mock.calls[1]?.[0]).toMatchObject({
      reason: 'amount-differs',
      amount: 30.5,
    })
  })

  it('is 400 for a reason or amount the service refuses', async () => {
    vi.mocked(reportProblem).mockResolvedValue('invalid')
    expect((await json({ token: 'x', reason: 'nope' })).status).toBe(400)
    const response = await send(
      new URLSearchParams({ token: 'x', locale: 'en' }),
      'application/x-www-form-urlencoded',
    )
    expect(response.headers.get('location')).toBe('https://site.test/report/x?done=invalid')
  })

  it('answers a form post with a redirect back to the report page', async () => {
    vi.mocked(reportProblem).mockResolvedValue('recorded')
    const form = new URLSearchParams({ token: '7.abc', locale: 'ar' })
    const response = await send(form, 'application/x-www-form-urlencoded')
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('https://site.test/ar/report/7.abc?done=recorded')
  })
})
