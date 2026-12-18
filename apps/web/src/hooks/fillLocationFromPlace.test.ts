import { describe, expect, it, vi } from 'vitest'
import { makeFillLocationFromPlace } from './fillLocationFromPlace'

const place = {
  placeId: 'ChIJabcdefghij',
  mapUrl: 'https://maps.google.com/?cid=1',
  location: [35.6178, 33.9808] as [number, number],
  address: 'Jounieh, Lebanon',
  governorate: 'keserwan' as const,
  city: 'jounieh' as string | null,
  region: 'keserwan-jbeil' as const,
  town: 'Jounieh' as string | null,
  townAr: 'جونية' as string | null,
  townSlug: 'jounieh' as string | null,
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
  it('fills point, link, address and the website region and town, ignoring a forged point', async () => {
    const { out, lookup } = await run({ googlePlaceId: 'ChIJabcdefghij', location: [0, 0] })
    expect(lookup).toHaveBeenCalledWith('ChIJabcdefghij')
    expect(out).toMatchObject({
      location: [35.6178, 33.9808],
      mapUrl: 'https://maps.google.com/?cid=1',
      address: 'Jounieh, Lebanon',
      region: 'keserwan-jbeil',
      town: 'Jounieh',
      townAr: 'جونية',
      townSlug: 'jounieh',
    })
  })

  it('never writes the magazine region or city, on any listing', async () => {
    const website = await run(
      { googlePlaceId: 'ChIJabcdefghij' },
      { submission: { status: 'awaiting_downpayment', plan: 'website' } },
    )
    expect(website.out).not.toHaveProperty('governorate')
    expect(website.out).not.toHaveProperty('city')
    const magazine = await run(
      { googlePlaceId: 'ChIJabcdefghij', governorate: 'matn', city: 'dbayeh' },
      { submission: { status: 'draft' }, googlePlaceId: null },
    )
    expect(magazine.out).toMatchObject({
      governorate: 'matn',
      city: 'dbayeh',
      region: 'keserwan-jbeil',
      town: 'Jounieh',
    })
  })

  it('empties the town when Google names none, so it must be typed', async () => {
    const { out } = await run({ googlePlaceId: 'ChIJabcdefghij', town: 'Old' }, undefined, {
      ...place,
      town: null,
      townAr: null,
      townSlug: null,
    })
    expect(out).toMatchObject({
      town: null,
      townAr: null,
      townSlug: null,
      region: 'keserwan-jbeil',
    })
  })

  it('does nothing when the id is unchanged or absent', async () => {
    const same = await run({ googlePlaceId: 'ChIJabcdefghij' }, { googlePlaceId: 'ChIJabcdefghij' })
    expect(same.lookup).not.toHaveBeenCalled()
    const none = await run({ name: 'x' })
    expect(none.lookup).not.toHaveBeenCalled()
  })

  it('leaves the write as it was when the lookup fails or the place is outside Lebanon', async () => {
    const { out } = await run({ googlePlaceId: 'ChIJabcdefghij', town: 'Beirut' }, undefined, {
      error: 'unavailable',
    })
    expect(out).toEqual({ googlePlaceId: 'ChIJabcdefghij', town: 'Beirut' })
  })
})
