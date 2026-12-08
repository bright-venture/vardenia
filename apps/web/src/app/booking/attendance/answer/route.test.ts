import { beforeEach, describe, expect, it, vi } from 'vitest'

const findByID = vi.fn()
const update = vi.fn()
vi.mock('payload', () => ({ getPayload: vi.fn(async () => ({ findByID, update })) }))
vi.mock('../../../../payload.config', () => ({ default: {} }))
vi.mock('../../../../lib/report', () => ({ reportError: vi.fn(async () => {}) }))
vi.mock('../../../../lib/rate-limit', async () => {
  const actual = await vi.importActual<typeof import('../../../../lib/rate-limit')>(
    '../../../../lib/rate-limit',
  )
  return { ...actual, withRateLimit: (handler: unknown) => handler }
})

const { POST } = await import('./route')
const { attendanceToken } = await import('../../../../lib/attendance')

beforeEach(() => {
  findByID.mockReset()
  update.mockReset()
})

describe('POST /booking/attendance/answer (the no-show "I did come" link)', () => {
  it('records "came" on a no-show booking with no receipt part in the form', async () => {
    const past = new Date(Date.now() - 3 * 86_400_000).toISOString()
    findByID.mockResolvedValue({ id: 7, status: 'no-show', start: past, end: past, business: 3 })
    update.mockResolvedValue({ docs: [{ id: 7 }] })
    const form = new FormData()
    form.set('token', attendanceToken(7))
    form.set('answer', 'came')
    form.set('locale', 'en')
    const response = await (POST as (r: Request) => Promise<Response>)(
      new Request('http://x/booking/attendance/answer', { method: 'POST', body: form }),
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toContain('done=recorded')
    expect(update).toHaveBeenCalledTimes(1)
    expect(update.mock.calls[0]![0].data).toMatchObject({ guestAnswer: 'came' })
  })
})
