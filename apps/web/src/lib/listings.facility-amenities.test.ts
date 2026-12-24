import { describe, expect, it, vi } from 'vitest'

vi.mock('../payload.config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: vi.fn() }))

import { HOTEL_FACILITY_AMENITIES } from '@vardenia/core'
import { facilityAmenityPairs } from './listings'

/**
 * A hotel's facility counts as the amenity it answers in the public filter
 * (22 December 2026). The query takes the two lists side by side, so they must
 * line up one to one.
 */
describe('facilityAmenityPairs', () => {
  it('lines up every facility with the amenity it answers', () => {
    const { facilities, amenities } = facilityAmenityPairs()
    expect(facilities).toHaveLength(amenities.length)
    const pairs = facilities.map((f, i) => `${f}>${amenities[i]}`)
    expect(pairs).toContain('outdoor-pool>pool')
    expect(pairs).toContain('indoor-pool>pool')
    expect(pairs).toContain('free-wifi>wifi')
    expect(pairs).toContain('parking-free>free-parking')
  })

  it('holds every mapped facility exactly once, none left out', () => {
    const { facilities } = facilityAmenityPairs()
    const all = Object.values(HOTEL_FACILITY_AMENITIES).flat()
    expect([...facilities].sort()).toEqual([...all].sort())
  })
})
