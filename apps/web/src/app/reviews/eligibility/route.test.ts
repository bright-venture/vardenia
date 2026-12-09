import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock('payload', () => ({ getPayload: vi.fn() }))
vi.mock('../../../payload.config', () => ({ default: {} }))
vi.mock('../../../lib/rate-limit', () => ({
  RATE_LIMIT: { MAX_PER_WINDOW: 60 },
  withRateLimit: (handler: (request: Request) => Promise<Response>) => handler,
}))
vi.mock('../../../lib/report', () => ({ reportError: vi.fn(async () => {}) }))
vi.mock('../../../lib/review-service', () => ({ checkReviewEligibility: vi.fn() }))

const { GET } = await import('./route')
const { getPayload } = await import('payload')
const { checkReviewEligibility } = await import('../../../lib/review-service')
const { reportError } = await import('../../../lib/report')

let user: Record<string, unknown> | null

const get = async (query = '?business=10') => {
  const response = await (GET as unknown as (request: Request) => Promise<Response>)(
    new Request(`http://x/reviews/eligibility${query}`),
  )
  return {
    status: response.status,
    cache: response.headers.get('cache-control'),
    body: (await response.json()) as Record<string, unknown>,
  }
}

beforeEach(() => {
  user = { id: 5, collection: 'customers', _verified: true }
  vi.mocked(getPayload).mockResolvedValue({ auth: vi.fn(async () => ({ user })) } as never)
  vi.mocked(checkReviewEligibility).mockReset()
  vi.mocked(reportError).mockClear()
})

describe('GET /reviews/eligibility', () => {
  it('answers eligible for a customer with a completed booking, never cached', async () => {
    vi.mocked(checkReviewEligibility).mockResolvedValue({ ok: true })
    expect(await get()).toEqual({ status: 200, cache: 'no-store', body: { eligible: true } })
    expect(vi.mocked(checkReviewEligibility).mock.calls[0]![0]).toMatchObject({
      businessId: 10,
      customerId: 5,
    })
  })

  it.each(['not-eligible', 'already-reviewed', 'not-found'] as const)(
    'answers not eligible with the reason %s',
    async (code) => {
      vi.mocked(checkReviewEligibility).mockResolvedValue({ ok: false, code })
      expect((await get()).body).toEqual({ eligible: false, code })
    },
  )

  it('answers 401 for a signed-out reader and 403 for staff or a partner', async () => {
    user = null
    expect((await get()).status).toBe(401)
    user = { id: 1, collection: 'users' }
    expect((await get()).status).toBe(403)
  })

  it('answers 400 for a missing or non-numeric business', async () => {
    expect((await get('')).status).toBe(400)
    expect((await get('?business=abc')).status).toBe(400)
  })

  it('reports an unexpected failure with its real error and answers 500', async () => {
    const cause = new Error('db down')
    vi.mocked(checkReviewEligibility).mockRejectedValue(cause)
    expect((await get()).status).toBe(500)
    expect(vi.mocked(reportError).mock.calls[0]![0]).toBe(cause)
  })
})
