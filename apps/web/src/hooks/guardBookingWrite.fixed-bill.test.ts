import { describe, expect, it } from 'vitest'
import type { CollectionBeforeValidateHook } from 'payload'
import { guardBookingWrite } from './guardBookingWrite'

/**
 * A nightlife package is billed at the price it was booked at, or at another
 * figure with a reason (22 December 2026). So is a stay (24 December 2026). A
 * table with no package, and every other service, keeps typing the bill as before.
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

const run = (user: unknown, original: Record<string, unknown>, sent: Record<string, unknown>) =>
  guardBookingWrite({
    data: { ...sent },
    req: { user },
    operation: 'update',
    originalDoc: original,
    context: {},
  } as unknown as Args) as Promise<Record<string, unknown>>

describe('the bill of a nightlife package', () => {
  it('is accepted at the package price, with no reason', async () => {
    await expect(run(owner, packaged, { amount: 450 })).resolves.toBeTruthy()
  })

  it('needs a reason for any other figure, naming the booked price', async () => {
    await expect(run(owner, packaged, { amount: 300 })).rejects.toThrow(/booked at 450/)
    await expect(
      run(owner, packaged, { amount: 600, billChangeReason: 'made-up' }),
    ).rejects.toThrow(/booked at 450/)
    await expect(
      run(owner, packaged, { amount: 300, billChangeReason: 'no-package' }),
    ).resolves.toMatchObject({ amount: 300, billChangeReason: 'no-package' })
    await expect(
      run(owner, packaged, { amount: 600, billChangeReason: 'ordered-more' }),
    ).resolves.toBeTruthy()
  })

  it('needs a note for "other", and keeps one for nothing else', async () => {
    await expect(
      run(owner, packaged, { amount: 300, billChangeReason: 'other', billChangeNote: ' ' }),
    ).rejects.toThrow(/note/)
    await expect(
      run(owner, packaged, { amount: 300, billChangeReason: 'other', billChangeNote: 'Refund' }),
    ).resolves.toMatchObject({ billChangeNote: 'Refund' })
    await expect(
      run(owner, packaged, { amount: 300, billChangeReason: 'no-package', billChangeNote: 'x' }),
    ).resolves.toMatchObject({ billChangeNote: null })
  })

  it('drops the reason when the bill goes back to the booked price', async () => {
    const changed = { ...packaged, amount: 300, billChangeReason: 'no-package' }
    await expect(run(owner, changed, { amount: 450 })).resolves.toMatchObject({
      billChangeReason: null,
    })
  })

  it('does not let the venue clear the reason of a changed bill', async () => {
    const changed = { ...packaged, amount: 300, billChangeReason: 'no-package' }
    await expect(run(owner, changed, { billChangeReason: null })).rejects.toThrow(/booked at 450/)
  })

  it('lets staff correct it without a reason', async () => {
    await expect(run(staff, packaged, { amount: 300 })).resolves.toBeTruthy()
  })

  it('treats a priced stay the same way', async () => {
    const stay = booking({ price: { total: 320, nights: 2 } })
    await expect(run(owner, stay, { amount: 320 })).resolves.toMatchObject({ amount: 320 })
    await expect(run(owner, stay, { amount: 250 })).rejects.toThrow(/booked at 320/)
    await expect(
      run(owner, stay, { amount: 250, billChangeReason: 'guest-count' }),
    ).resolves.toMatchObject({ amount: 250, billChangeReason: 'guest-count' })
  })

  it('asks for nothing on a table without a package, or another service', async () => {
    await expect(
      run(owner, booking({ price: { total: 450 } }), { amount: 300 }),
    ).resolves.toBeTruthy()
    await expect(
      run(owner, booking(), { amount: 300, billChangeReason: 'other' }),
    ).resolves.toMatchObject({ billChangeReason: null })
  })
})
