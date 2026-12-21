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
    // The previous place's town, sent back unchanged (the admin picker).
    const { out } = await run(
      { googlePlaceId: 'ChIJabcdefghij', town: 'Old' },
      { town: 'Old' },
      {
        ...place,
        town: null,
        townAr: null,
        townSlug: null,
      },
    )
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

  /** Brummana High School: Google has only Arabic for it (21 December 2026). */
  it('keeps the English address and the typed town when Google only has Arabic', async () => {
    const arabicOnly = {
      ...place,
      address: 'برومانا, رومية، Lebanon',
      region: 'mount-lebanon',
      town: null,
      townAr: 'رومية',
      townSlug: null,
    }
    const { out } = await run(
      {
        googlePlaceId: 'ChIJabcdefghij',
        address: 'Brummana High School, Roumieh, Lebanon',
        region: 'mount-lebanon',
        town: 'Broummana',
        townAr: '',
      },
      undefined,
      arabicOnly,
    )
    expect(out).toMatchObject({
      address: 'Brummana High School, Roumieh, Lebanon',
      region: 'mount-lebanon',
      town: 'Broummana',
    })
    // Nothing typed: Google's Arabic address and an empty town, to be filled.
    const bare = await run({ googlePlaceId: 'ChIJabcdefghij' }, undefined, arabicOnly)
    expect(bare.out).toMatchObject({ address: 'برومانا, رومية، Lebanon', town: null })
  })

  it("never keeps the previous place's address and town, sent back unchanged", async () => {
    const { out } = await run(
      { googlePlaceId: 'ChIJabcdefghij', address: 'Old street, Jounieh', town: 'Jounieh' },
      { googlePlaceId: 'ChIJold', address: 'Old street, Jounieh', town: 'Jounieh' },
      { ...place, address: 'برومانا, رومية، Lebanon', town: null, townAr: 'رومية', townSlug: null },
    )
    expect(out).toMatchObject({ address: 'برومانا, رومية، Lebanon', town: null })
  })

  it("keeps Google's address when it is not Arabic, whatever was sent", async () => {
    const { out } = await run({ googlePlaceId: 'ChIJabcdefghij', address: 'Old address' })
    expect(out.address).toBe('Jounieh, Lebanon')
  })
})
