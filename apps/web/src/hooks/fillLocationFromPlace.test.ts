import { describe, expect, it, vi } from 'vitest'
import { makeFillLocationFromPlace } from './fillLocationFromPlace'

const place = {
  placeId: 'ChIJabcdefghij',
  mapUrl: 'https://maps.google.com/?cid=1',
  location: [35.6178, 33.9808] as [number, number],
  address: 'Jounieh, Lebanon',
  governorate: 'keserwan' as const,
  city: 'jounieh' as string | null,
}
const run = async (
  data: Record<string, unknown>,
  originalDoc?: Record<string, unknown>,
  result: unknown = place,
) => {
  const lookup = vi.fn(async () => result as never)
  const hook = makeFillLocationFromPlace(lookup)
  const out = await (hook as unknown as (a: unknown) => Promise<Record<string, unknown>>)({
    data,
    originalDoc,
    req: { locale: 'en' },
  })
  return { out, lookup }
}

describe('fillLocationFromPlace', () => {
  it('fills point, link, address, region and city from the server lookup, ignoring a forged point', async () => {
    const { out, lookup } = await run({ googlePlaceId: 'ChIJabcdefghij', location: [0, 0] })
    expect(lookup).toHaveBeenCalledWith('ChIJabcdefghij')
    expect(out).toMatchObject({
      location: [35.6178, 33.9808],
      mapUrl: 'https://maps.google.com/?cid=1',
      address: 'Jounieh, Lebanon',
      governorate: 'keserwan',
      city: 'jounieh',
    })
  })

  it('sets the city to null when Google gave none of ours', async () => {
    const { out } = await run({ googlePlaceId: 'ChIJabcdefghij', city: 'beirut' }, undefined, {
      ...place,
      city: null,
    })
    expect(out.city).toBeNull()
    expect(out.governorate).toBe('keserwan')
  })

  it('keeps the chosen region when Google could not give one', async () => {
    const { out } = await run(
      { googlePlaceId: 'ChIJabcdefghij', governorate: 'chouf' },
      undefined,
      {
        ...place,
        governorate: null,
        city: null,
      },
    )
    expect(out.governorate).toBe('chouf')
    expect(out.city).toBeNull()
  })

  it('never touches region or city of a magazine form listing, but still fills the point', async () => {
    const { out } = await run(
      { googlePlaceId: 'ChIJabcdefghij', governorate: 'matn', city: 'dbayeh' },
      { submission: { status: 'draft' }, googlePlaceId: null },
    )
    expect(out).toMatchObject({ governorate: 'matn', city: 'dbayeh', location: [35.6178, 33.9808] })
  })

  it('applies region and city to a website-only listing, which is not a magazine form', async () => {
    const { out } = await run(
      { googlePlaceId: 'ChIJabcdefghij' },
      { submission: { status: 'awaiting_downpayment', plan: 'website' } },
    )
    expect(out).toMatchObject({ governorate: 'keserwan', city: 'jounieh' })
  })

  it('does nothing when the id is unchanged or absent', async () => {
    const same = await run({ googlePlaceId: 'ChIJabcdefghij' }, { googlePlaceId: 'ChIJabcdefghij' })
    expect(same.lookup).not.toHaveBeenCalled()
    const none = await run({ name: 'x' })
    expect(none.lookup).not.toHaveBeenCalled()
  })

  it('leaves the write as it was when the lookup fails or the place is outside Lebanon', async () => {
    const { out } = await run({ googlePlaceId: 'ChIJabcdefghij', city: 'beirut' }, undefined, {
      error: 'unavailable',
    })
    expect(out).toEqual({ googlePlaceId: 'ChIJabcdefghij', city: 'beirut' })
  })
})
