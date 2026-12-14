import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/rate-limit', () => ({
  withRateLimit: (handler: (request: Request) => Promise<Response>) => handler,
}))
vi.mock('../../lib/google-places', () => ({ lookupPlace: vi.fn() }))

const { GET } = await import('./route')
const { lookupPlace } = await import('../../lib/google-places')

const get = async (query: string) => {
  const response = await (GET as unknown as (r: Request) => Promise<Response>)(
    new Request(`http://x/place-lookup${query}`),
  )
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

describe('GET /place-lookup', () => {
  beforeEach(() => vi.mocked(lookupPlace).mockReset())

  it('returns the resolved place', async () => {
    vi.mocked(lookupPlace).mockResolvedValue({ placeId: 'p', city: null } as never)
    const r = await get('?id=ChIJabcdefghij')
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ ok: true, place: { placeId: 'p' } })
  })

  it('503 when search is unavailable, 422 outside Lebanon, 400 for a bad id', async () => {
    vi.mocked(lookupPlace).mockResolvedValueOnce({ error: 'unavailable' })
    expect((await get('?id=x')).status).toBe(503)
    vi.mocked(lookupPlace).mockResolvedValueOnce({ error: 'outside-lebanon' })
    expect((await get('?id=x')).status).toBe(422)
    vi.mocked(lookupPlace).mockResolvedValueOnce({ error: 'bad-id' })
    expect((await get('')).status).toBe(400)
  })
})
