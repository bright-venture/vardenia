import { describe, expect, it } from 'vitest'
import { rankNearHere, rankSimilar, type Similar } from './similar'

// [lng, lat]
const BROUMMANA: [number, number] = [35.6406, 33.8826]
const BEIT_MERY: [number, number] = [35.5985, 33.8586] // about 5 km
const JOUNIEH: [number, number] = [35.6178, 33.9808] // about 11 km
const TYRE: [number, number] = [35.2033, 33.2704] // far

const subject: Similar = {
  id: 1,
  subcategories: ['burgers'],
  location: BROUMMANA,
  city: 'broummana',
  governorate: 'mount-lebanon',
  amenities: ['parking', 'terrace', 'kids'],
  priceRange: '2',
  brand: 9,
}
const at = (id: number, extra: Partial<Similar> = {}): Similar => ({
  id,
  subcategories: ['burgers'],
  ...extra,
})

describe('rankSimilar', () => {
  it('scores amenities, price and photo, not distance alone', () => {
    const closerButBare = at(2, { location: BEIT_MERY, priceRange: '4' })
    const fartherButAlike = at(3, {
      location: JOUNIEH,
      amenities: ['parking', 'terrace', 'kids'],
      priceRange: '2',
      hasPhoto: true,
    })
    const picks = rankSimilar(subject, [closerButBare, fartherButAlike])
    expect(picks.map((p) => p.id)).toEqual([3, 2])
    expect(picks.every((p) => p.near)).toBe(true)
    expect(picks[0]!.km).toBeGreaterThan(5)
  })

  it("leaves out the listing's own brand and keeps one place per other brand", () => {
    const picks = rankSimilar(subject, [
      at(2, { brand: 9, location: BEIT_MERY }),
      at(3, { brand: 5, location: BEIT_MERY }),
      at(4, { brand: 5, location: BEIT_MERY }),
      at(5, { location: JOUNIEH }),
    ])
    expect(picks.map((p) => p.id)).toEqual([3, 5])
  })

  it('prefers the same kind, and falls back to the category when none match', () => {
    const other = at(2, { subcategories: ['sushi'], location: BEIT_MERY })
    const same = at(3, { location: TYRE })
    expect(rankSimilar(subject, [other, same]).map((p) => p.id)).toEqual([3])
    expect(rankSimilar(subject, [other]).map((p) => p.id)).toEqual([2])
  })

  it('marks a far place not near, and uses the town without pins', () => {
    const [far] = rankSimilar(subject, [at(2, { location: TYRE })])
    expect(far).toMatchObject({ id: 2, near: false })
    const town = rankSimilar({ ...subject, location: null }, [
      at(3, { governorate: 'mount-lebanon' }),
      at(4, { city: 'broummana' }),
    ])
    expect(town.map((p) => p.id)).toEqual([4, 3])
    expect(town[0]).toMatchObject({ km: null, near: true })
  })
})

describe('rankNearHere', () => {
  it('offers only places really near, nearest first, one per brand', () => {
    const picks = rankNearHere(subject, [
      at(2, { location: JOUNIEH }),
      at(3, { location: BEIT_MERY, brand: 4 }),
      at(4, { location: BEIT_MERY, brand: 4 }),
      at(5, { location: TYRE }),
      at(6, { location: BEIT_MERY, brand: 9 }),
    ])
    expect(picks.map((p) => p.id)).toEqual([3, 2])
  })

  it('without a pin, only the same town', () => {
    const picks = rankNearHere({ ...subject, location: null }, [
      at(2, { governorate: 'mount-lebanon' }),
      at(3, { city: 'broummana' }),
    ])
    expect(picks.map((p) => p.id)).toEqual([3])
  })
})
