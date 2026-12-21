import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import { listingsNeedingPin, needsPin } from './partner-pin'

describe('needsPin', () => {
  it('asks until a listing has both its pin and its website region', () => {
    expect(needsPin({ location: null, region: null })).toBe(true)
    expect(needsPin({ location: [35.6, 33.9], region: null })).toBe(true)
    expect(needsPin({ location: null, region: 'mount-lebanon' })).toBe(true)
    expect(needsPin({ location: [35.6, 33.9], region: 'mount-lebanon' })).toBe(false)
  })
})

describe('listingsNeedingPin', () => {
  it("returns only the owner's listings still without a place", async () => {
    const find = vi.fn(async () => ({
      docs: [
        { id: 33, name: 'Burger King Broummana', location: [35.6, 33.9], region: 'mount-lebanon' },
        { id: 34, name: 'Burger King Baalbek', location: null, region: null },
      ],
    }))
    const payload = { find } as unknown as Payload
    expect(await listingsNeedingPin(payload, ['33', 34, 'x'])).toEqual([
      { id: 34, name: 'Burger King Baalbek' },
    ])
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: [33, 34] } } }))
  })

  it('reads nothing for an owner with no listings', async () => {
    const find = vi.fn()
    expect(await listingsNeedingPin({ find } as unknown as Payload, [])).toEqual([])
    expect(find).not.toHaveBeenCalled()
  })
})
