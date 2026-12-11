import { describe, expect, it } from 'vitest'
import { placeListingLines } from './payment-panel'

const places = [
  { id: 1, position: 1, governorate: 'beirut' },
  { id: 2, position: 2, governorate: 'matn', newBranch: true, address: 'Jdeideh main road' },
  { id: 3, position: 3, governorate: 'keserwan', samePlaceAs: 2 },
]

describe('placeListingLines', () => {
  it('names each listing and where each place is', () => {
    const lines = places.map((p) => placeListingLines(p, places, 'Cedar Grill'))
    expect(lines[0]).toEqual({
      where: 'Where: Beirut',
      listing: 'Website listing: Cedar Grill Beirut (this listing)',
    })
    expect(lines[1]!.listing).toBe(
      'Website listing: Cedar Grill Matn, a new listing with its own QR code, made when this one is published. Address: Jdeideh main road',
    )
    expect(lines[2]!.listing).toBe(
      'Website listing: Cedar Grill Matn (same location as place no. 2)',
    )
  })

  it('keeps the business name when every place is one location', () => {
    const one = [places[0]!, { id: 4, position: 2, governorate: 'matn' }]
    expect(placeListingLines(one[1]!, one, 'Cedar Grill').listing).toBe(
      'Website listing: Cedar Grill (this listing, same location as place no. 1)',
    )
  })
})
