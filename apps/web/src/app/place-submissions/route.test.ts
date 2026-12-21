import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('payload', () => ({
  getPayload: vi.fn(async () => ({ auth: async () => ({ user: null }) })),
}))
vi.mock('../../payload.config', () => ({ default: {} }))
vi.mock('../../lib/rate-limit', () => ({
  withRateLimit: (handler: (request: Request) => Promise<Response>) => handler,
}))
vi.mock('../../lib/scan-guard', () => ({ clientIp: () => '203.0.113.9' }))
vi.mock('../../lib/turnstile', () => ({ verifyTurnstile: vi.fn() }))
vi.mock('../../lib/place-submission', () => ({ openPlaceSession: vi.fn() }))

const { POST } = await import('./route')
const { verifyTurnstile } = await import('../../lib/turnstile')
const { openPlaceSession } = await import('../../lib/place-submission')
const { getPayload } = await import('payload')

const DATA = {
  name: 'Cafe Cedar',
  kind: 'cafes',
  governorate: 'beirut',
  city: 'beirut',
  address: 'Hamra',
  ownerName: 'Sami',
  ownerEmail: 'sami@example.com',
  ownerPhone: '70123456',
  payVardenia: 'whish',
  layout: 'full-page',
  issue: 1,
  listingNumber: 5,
  locale: 'en',
}

const post = async (body: unknown, type = 'application/json') => {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  const response = await (POST as unknown as (request: Request) => Promise<Response>)(
    new Request('http://x/place-submissions', {
      method: 'POST',
      headers: { 'content-type': type, 'content-length': String(text.length) },
      body: text,
    }),
  )
  return {
    status: response.status,
    cache: response.headers.get('cache-control'),
    body: (await response.json()) as Record<string, unknown>,
  }
}

beforeEach(() => {
  vi.mocked(verifyTurnstile).mockReset().mockResolvedValue({ ok: true, skipped: true })
  vi.mocked(openPlaceSession).mockReset()
})

describe('POST /place-submissions', () => {
  it('refuses a failed Turnstile check with 403, before any write', async () => {
    vi.mocked(verifyTurnstile).mockResolvedValue({ ok: false, reason: 'missing-token' })
    const r = await post({ data: DATA })
    expect(r.status).toBe(403)
    expect(r.body).toMatchObject({ ok: false, code: 'missing-token' })
    expect(openPlaceSession).not.toHaveBeenCalled()
  })

  it('reads the token from the JSON body', async () => {
    vi.mocked(openPlaceSession).mockResolvedValue({
      ok: false,
      code: 'error',
      message: 'x',
    })
    await post({ data: DATA, turnstileToken: 'tok' })
    expect(verifyTurnstile).toHaveBeenCalledWith('tok', '203.0.113.9')
  })

  it('refuses a non-JSON body with 415', async () => {
    const r = await post('x', 'multipart/form-data; boundary=a')
    expect(r.status).toBe(415)
    expect(openPlaceSession).not.toHaveBeenCalled()
  })

  it('400s with field errors for invalid data, and for an unknown kind', async () => {
    const bad = await post({ data: { ...DATA, name: '' } })
    expect(bad.status).toBe(400)
    expect(bad.body.errors).toHaveProperty('name')
    const hidden = await post({ data: { ...DATA, kind: 'spaceport' } })
    expect(hidden.status).toBe(400)
    expect(hidden.body.errors).toHaveProperty('kind')
    expect(openPlaceSession).not.toHaveBeenCalled()
  })

  it.each([
    ['number-unavailable', 409],
    ['layout-unavailable', 409],
    ['no-range', 422],
    ['kind-unavailable', 400],
    ['error', 500],
  ] as const)('maps %s to %i', async (code, status) => {
    vi.mocked(openPlaceSession).mockResolvedValue({ ok: false, code, message: 'm' })
    const r = await post({ data: DATA })
    expect(r.status).toBe(status)
    expect(r.body).toEqual({ ok: false, code, message: 'm' })
    expect(r.cache).toBe('no-store')
  })

  it('builds the upload link in the language the form was sent in', async () => {
    vi.mocked(openPlaceSession).mockResolvedValue({
      ok: true,
      sessionToken: 'tok',
      expiresAt: '2026-11-23T10:30:00.000Z',
      price: 500,
      downpaymentAmount: 250,
      currency: 'USD',
    })
    const r = await post({ data: { ...DATA, locale: 'ar' }, turnstileToken: 't' })
    expect((r.body as { uploadUrl: string }).uploadUrl).toBe(
      'http://localhost:3000/ar/magazine-places/upload#t=tok',
    )
  })

  // Step 3 makes no listing (2 December 2026): no reference until Submit.
  it('answers 201 with the token, expiry, price and the QR upload link only', async () => {
    vi.mocked(openPlaceSession).mockResolvedValue({
      ok: true,
      sessionToken: 'secret-token',
      expiresAt: '2026-11-23T10:30:00.000Z',
      price: 500,
      downpaymentAmount: 250,
      currency: 'USD',
    })
    const r = await post({ data: DATA, turnstileToken: 't' })
    expect(r.status).toBe(201)
    expect(r.cache).toBe('no-store')
    expect(r.body).toEqual({
      ok: true,
      sessionToken: 'secret-token',
      expiresAt: '2026-11-23T10:30:00.000Z',
      price: 500,
      downpaymentAmount: 250,
      currency: 'USD',
      uploadUrl: 'http://localhost:3000/en/magazine-places/upload#t=secret-token',
    })
    // The token rides in the fragment, never in a query string.
    expect(new URL((r.body as { uploadUrl: string }).uploadUrl).search).toBe('')
    // No reference and no owner details reach the browser.
    const text = JSON.stringify(r.body)
    expect(r.body).not.toHaveProperty('reference')
    expect(text).not.toContain('sami@example.com')
    expect(text).not.toContain('70123456')
    expect(openPlaceSession).toHaveBeenCalledTimes(1)
  })
})

describe('a signed-in partner adding another place', () => {
  const signedIn = (user: unknown) =>
    vi.mocked(getPayload).mockResolvedValue({ auth: vi.fn(async () => ({ user })) } as never)
  const emailSent = () => vi.mocked(openPlaceSession).mock.calls[0]?.[0].input.ownerEmail

  beforeEach(() => {
    vi.mocked(openPlaceSession).mockResolvedValue({ ok: false, code: 'error', message: 'x' })
  })

  it('always uses their own email, whatever the form sent', async () => {
    signedIn({ id: 3, collection: 'business-users', email: 'Rita@Example.com' })
    await post({ data: { ...DATA, ownerEmail: 'someone.else@example.com' } })
    expect(emailSent()).toBe('rita@example.com')
  })

  it('leaves the email alone for a visitor, a customer or staff', async () => {
    for (const user of [null, { id: 4, collection: 'customers', email: 'c@example.com' }]) {
      vi.mocked(openPlaceSession).mockClear()
      signedIn(user)
      await post({ data: DATA })
      expect(emailSent()).toBe('sami@example.com')
    }
  })
})
