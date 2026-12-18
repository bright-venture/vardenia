import { describe, expect, it, vi } from 'vitest'
import { lookupPlace, placeIdProblem } from './google-places'

const details = {
  id: 'ChIJabcdefghij',
  location: { latitude: 33.9808, longitude: 35.6178 },
  formattedAddress: 'Jounieh, Lebanon',
  googleMapsUri: 'https://maps.google.com/?cid=1',
  addressComponents: [{ longText: 'Jounieh', types: ['locality'] }],
}
const ok = (body: unknown) => vi.fn(async () => Response.json(body))

describe('placeIdProblem', () => {
  it('accepts a place id and refuses anything that could change the request path', () => {
    expect(placeIdProblem('ChIJabc_-123')).toBeNull()
    expect(placeIdProblem('')).not.toBeNull()
    expect(placeIdProblem('../x')).not.toBeNull()
    expect(placeIdProblem('a?b=1')).not.toBeNull()
  })
})

describe('lookupPlace', () => {
  it('reads the place with the server key and a narrow field mask', async () => {
    const fetcher = ok(details)
    const r = await lookupPlace('ChIJabcdefghij', { key: 'k', fetcher })
    expect(r).toMatchObject({ placeId: 'ChIJabcdefghij', city: 'jounieh', governorate: 'keserwan' })
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/v1/places/ChIJabcdefghij')
    const headers = init.headers as Record<string, string>
    expect(headers['X-Goog-Api-Key']).toBe('k')
    expect(headers['X-Goog-FieldMask']).toBe(
      'id,location,formattedAddress,googleMapsUri,addressComponents',
    )
  })

  it('is unavailable without a key, and asks Google nothing', async () => {
    const fetcher = ok(details)
    expect(await lookupPlace('ChIJabcdefghij', { key: '', fetcher })).toEqual({
      error: 'unavailable',
    })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('refuses a bad id before any request', async () => {
    const fetcher = ok(details)
    expect(await lookupPlace('../x', { key: 'k', fetcher })).toEqual({ error: 'bad-id' })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('reports a Google failure as unavailable, never throws', async () => {
    const fetcher = vi.fn(async () => new Response('no', { status: 500 }))
    expect(await lookupPlace('ChIJabcdefghij', { key: 'k', fetcher })).toEqual({
      error: 'unavailable',
    })
    const boom = vi.fn(async () => {
      throw new Error('network')
    })
    expect(await lookupPlace('ChIJabcdefghij', { key: 'k', fetcher: boom })).toEqual({
      error: 'unavailable',
    })
  })

  it('passes outside-lebanon through', async () => {
    const fetcher = ok({ ...details, location: { latitude: 36.2, longitude: 37.1 } })
    expect(await lookupPlace('ChIJabcdefghij', { key: 'k', fetcher })).toEqual({
      error: 'outside-lebanon',
    })
  })

  it('reads the town in Arabic with a second, address-only request', async () => {
    const fetcher = vi.fn(async (url: string) =>
      Response.json(
        url.includes('languageCode=ar')
          ? { addressComponents: [{ longText: 'زوق مصبح', types: ['locality'] }] }
          : { ...details, addressComponents: [{ longText: 'Zouk Mosbeh', types: ['locality'] }] },
      ),
    )
    const r = await lookupPlace('ChIJabcdefghij', { key: 'k', fetcher: fetcher as never })
    expect(r).toMatchObject({ town: 'Zouk Mosbeh', townAr: 'زوق مصبح', townSlug: 'zouk-mosbeh' })
    const [, init] = fetcher.mock.calls[1] as unknown as [string, RequestInit]
    expect((init.headers as Record<string, string>)['X-Goog-FieldMask']).toBe('addressComponents')
  })

  it('still answers when the Arabic read fails', async () => {
    let calls = 0
    const fetcher = vi.fn(async () =>
      calls++ === 0 ? Response.json(details) : new Response('no', { status: 500 }),
    )
    const r = await lookupPlace('ChIJabcdefghij', { key: 'k', fetcher: fetcher as never })
    expect(r).toMatchObject({ town: 'Jounieh', townAr: 'جونية', townSlug: 'jounieh' })
  })
})
