import { describe, expect, it, vi } from 'vitest'
import type { CollectionBeforeOperationHook } from 'payload'
import { Businesses } from '../collections/Businesses'
import { guardPartnerListingWrite } from './guardPartnerListingWrite'

/**
 * One owner account, several listings, each its own service (18 December
 * 2026): a restaurant, a hotel, a guest house and a nightlife venue under one
 * login each save their own settings; none is affected by the others.
 */
type Args = Parameters<CollectionBeforeOperationHook>[0]
const owner = { id: 5, collection: 'business-users', businesses: [10, 11, 12, 13] }
const listings: Record<number, Record<string, unknown>> = {
  10: {
    id: 10,
    subcategories: ['restaurants'],
    openingHours: [{ day: 'fri', opens: '12:00', closes: '23:00', closed: false }],
  },
  11: { id: 11, subcategories: ['hotels'] },
  12: { id: 12, subcategories: ['getaways'] },
  13: {
    id: 13,
    subcategories: ['nightlife'],
    openingHours: [{ day: 'fri', opens: '21:00', closes: '03:00', closed: false }],
  },
}

const run = (id: number, data: unknown) => {
  const args = { id, data, overrideAccess: false }
  return {
    args,
    promise: Promise.resolve(
      guardPartnerListingWrite({
        args,
        operation: 'update',
        overrideAccess: false,
        collection: Businesses as never,
        context: {},
        req: {
          user: owner,
          payload: {
            findByID: vi.fn(async ({ id: at }: { id: number }) => listings[at]),
            find: vi.fn(async () => ({ docs: [] })),
          },
        },
      } as unknown as Args),
    ),
  }
}

describe('one owner, four services', () => {
  it.each([
    [
      10,
      'restaurant',
      { cancellationNoticeHours: 6, durationMode: 'open', minPartySize: 1, maxPartySize: 10 },
    ],
    [11, 'hotel', { cancellationNoticeHours: 24, checkInTime: '15:00', checkOutTime: '11:00' }],
    [12, 'guest house', { cancellationNoticeHours: 48, maxDurationMinutes: 1440 * 7 }],
    [
      13,
      'nightlife venue',
      { cancellationNoticeHours: 12, durationMode: 'open', maxPartySize: 12 },
    ],
  ])('listing %i (%s) saves its own booking settings', async (id, _name, booking) => {
    const ok = run(id, { booking })
    await expect(ok.promise).resolves.toBe(ok.args)
  })

  it.each([
    [10, { checkInTime: '15:00' }],
    [11, { durationMode: 'open' }],
    [12, { minPartySize: 2 }],
  ])("listing %i cannot use another service's setting", async (id, booking) => {
    await expect(run(id, { booking }).promise).rejects.toThrow()
  })

  it('refuses a listing the owner does not hold', async () => {
    listings[99] = { id: 99, subcategories: ['restaurants'] }
    await expect(run(99, { booking: { leadTimeMinutes: 10 } }).promise).rejects.toThrow(
      /own listings/,
    )
  })
})
