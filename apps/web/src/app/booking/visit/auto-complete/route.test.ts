import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('payload', () => ({ getPayload: vi.fn(async () => ({ marker: 'payload' })) }))
vi.mock('../../../../payload.config', () => ({ default: {} }))
vi.mock('../../../../lib/report', () => ({ reportError: vi.fn(async () => {}) }))
vi.mock('../../../../lib/visit-confirmation', () => ({ autoCompleteVisits: vi.fn() }))

const { POST } = await import('./route')
const { autoCompleteVisits } = await import('../../../../lib/visit-confirmation')
const { reportError } = await import('../../../../lib/report')

const call = (authorization?: string) =>
  (POST as unknown as (request: Request) => Promise<Response>)(
    new Request('http://x/booking/visit/auto-complete', {
      method: 'POST',
      headers: authorization ? { authorization } : {},
    }),
  )

beforeEach(() => {
  process.env.CRON_SECRET = 'sekret'
  delete process.env.AFTER_VISIT_BILLING
  vi.mocked(autoCompleteVisits).mockReset()
  vi.mocked(reportError).mockClear()
})

describe('POST /booking/visit/auto-complete', () => {
  it('does nothing while the bill flow is hidden (AFTER_VISIT_BILLING=off)', async () => {
    process.env.AFTER_VISIT_BILLING = 'off'
    const response = await call('Bearer sekret')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, skipped: true })
    expect(autoCompleteVisits).not.toHaveBeenCalled()
  })

  it('is 404 without the scheduler secret and does nothing', async () => {
    expect((await call()).status).toBe(404)
    expect((await call('Bearer wrong')).status).toBe(404)
    expect(autoCompleteVisits).not.toHaveBeenCalled()
  })

  it('is 404 when no secret is configured, even with a header', async () => {
    delete process.env.CRON_SECRET
    expect((await call('Bearer undefined')).status).toBe(404)
    expect(autoCompleteVisits).not.toHaveBeenCalled()
  })

  it('runs the job for the scheduler and returns the counts, uncached', async () => {
    vi.mocked(autoCompleteVisits).mockResolvedValue({ completed: 2, failed: 0 })
    const response = await call('Bearer sekret')
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({ ok: true, completed: 2, failed: 0 })
    expect(reportError).not.toHaveBeenCalled()
  })

  it('reports failures as a warning without tokens or ids in the payload', async () => {
    vi.mocked(autoCompleteVisits).mockResolvedValue({ completed: 1, failed: 3 })
    expect((await call('Bearer sekret')).status).toBe(200)
    expect(reportError).toHaveBeenCalledTimes(1)
    const context = vi.mocked(reportError).mock.calls[0]?.[1]
    expect(context).toMatchObject({
      source: 'visit.auto-complete',
      level: 'warning',
      extra: { completed: 1, failed: 3 },
    })
  })

  it('is 500 and reported when the job throws', async () => {
    vi.mocked(autoCompleteVisits).mockRejectedValue(new Error('db'))
    expect((await call('Bearer sekret')).status).toBe(500)
    expect(reportError).toHaveBeenCalledTimes(1)
  })
})
