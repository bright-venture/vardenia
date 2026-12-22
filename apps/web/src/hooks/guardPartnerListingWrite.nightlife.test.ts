import { describe, expect, it, vi } from 'vitest'
import type { CollectionBeforeOperationHook } from 'payload'
import { Businesses } from '../collections/Businesses'
import { guardPartnerListingWrite } from './guardPartnerListingWrite'

/**
 * A nightlife owner's booking settings (18 December 2026): like a restaurant's,
 * and never the team's switches. Only listings whose one kind is nightlife.
 */
type Args = Parameters<CollectionBeforeOperationHook>[0]
const owner = { id: 5, collection: 'business-users', businesses: [10] }

const run = (data: unknown, saved: Record<string, unknown>) => {
  const args = { id: 10, data, overrideAccess: false }
  const promise = guardPartnerListingWrite({
    args,
    operation: 'update',
    overrideAccess: false,
    collection: Businesses as never,
    context: {},
    req: {
      user: owner,
      payload: { findByID: vi.fn(async () => saved), find: vi.fn(async () => ({ docs: [] })) },
    },
  } as unknown as Args)
  return { promise: Promise.resolve(promise), args }
}

const nightlife = { id: 10, subcategories: ['nightlife'] }

describe('a nightlife owner changing booking settings', () => {
  it('may set notice, lead time, group sizes, days ahead and how long a table is held', async () => {
    const ok = run(
      {
        booking: {
          cancellationNoticeHours: 12,
          leadTimeMinutes: 60,
          minPartySize: 2,
          maxPartySize: 12,
          maxAdvanceDays: 30,
          durationMode: 'open',
          lastBookingMinutes: '30',
        },
      },
      nightlife,
    )
    await expect(ok.promise).resolves.toBe(ok.args)
  })

  it('still cannot switch booking on, set capacity or auto-confirm', async () => {
    for (const key of ['enabled', 'capacity', 'autoConfirm']) {
      const bad = run({ booking: { [key]: true } }, nightlife)
      await expect(bad.promise, key).rejects.toThrow()
    }
  })

  it('takes only one of the four last booking choices', async () => {
    for (const value of ['45', 60, null, '']) {
      const bad = run({ booking: { lastBookingMinutes: value } }, nightlife)
      await expect(bad.promise, String(value)).rejects.toThrow(/lastBookingMinutes/)
    }
  })

  it('still refuses a hotel-only key', async () => {
    const bad = run({ booking: { checkInTime: '15:00' } }, nightlife)
    await expect(bad.promise).rejects.toThrow(/hotel or guest house/)
  })

  it('is refused for a cafe, as before', async () => {
    const bad = run({ booking: { leadTimeMinutes: 30 } }, { id: 10, subcategories: ['cafes'] })
    await expect(bad.promise).rejects.toThrow(/cannot be changed/)
  })
})
