import { describe, expect, it } from 'vitest'
import type { CollectionBeforeValidateHook } from 'payload'
import { guardBookingWrite } from './guardBookingWrite'

/**
 * A nightlife booking with a package has its bill fixed when it is made
 * (18 December 2026): the venue enters exactly the price saved with the
 * booking, no other figure. A table with no package, and every other service,
 * keeps typing the bill as before.
 */
type Args = Parameters<CollectionBeforeValidateHook>[0]

const owner = { id: 7, collection: 'business-users', businesses: [10] }
const staff = { id: 1, collection: 'users', roles: ['staff'] }
const past = new Date(Date.now() - 24 * 3_600_000).toISOString()

const booking = (over: Record<string, unknown> = {}) => ({
  status: 'confirmed',
  customer: 5,
  business: 10,
  start: past,
  end: past,
  ...over,
})
const packaged = booking({ nightlife: { packageId: 'vip' }, price: { total: 450 } })

const run = (user: unknown, original: Record<string, unknown>, amount: unknown) =>
  guardBookingWrite({
    data: { amount },
    req: { user },
    operation: 'update',
    originalDoc: original,
    context: {},
  } as unknown as Args)

describe('the bill of a nightlife package', () => {
  it('is accepted exactly as the package price', async () => {
    await expect(run(owner, packaged, 450)).resolves.toBeTruthy()
  })
  it('refuses any other figure from the venue, naming the price', async () => {
    await expect(run(owner, packaged, 300)).rejects.toThrow(/fixed .*450/i)
    await expect(run(owner, packaged, 600)).rejects.toThrow(/fixed .*450/i)
  })
  it('lets staff correct it', async () => {
    await expect(run(staff, packaged, 300)).resolves.toBeTruthy()
  })
  it('is not applied to a table without a package, or to another service', async () => {
    await expect(run(owner, booking({ price: { total: 450 } }), 300)).resolves.toBeTruthy()
    await expect(run(owner, booking(), 300)).resolves.toBeTruthy()
  })
})
