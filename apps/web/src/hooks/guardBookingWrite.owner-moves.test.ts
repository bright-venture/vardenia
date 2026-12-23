import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CollectionBeforeValidateHook } from 'payload'
import { guardBookingWrite } from './guardBookingWrite'

/**
 * A restaurant, nightlife venue, hotel or guest house cannot call off a booking that has started, and may say the
 * guest did not arrive from the start on (23 December 2026). A PATCH sent by
 * hand meets the rule here; the dashboard only hides the buttons.
 */

type Args = Parameters<CollectionBeforeValidateHook>[0]

const owner = { id: 7, collection: 'business-users' }
const staff = { id: 1, collection: 'users', roles: ['staff'] }

const change = (
  status: string,
  time: string,
  { user = owner as object, kind = 'nightlife', from = 'confirmed' } = {},
) => {
  vi.setSystemTime(new Date(`2027-03-01T${time}:00.000Z`))
  const data = { status }
  return guardBookingWrite({
    data,
    req: {
      user,
      payload: { findByID: async () => ({ id: 10, subcategories: [kind] }) },
      data,
    },
    operation: 'update',
    originalDoc: {
      id: 99,
      status: from,
      customer: 5,
      business: 10,
      start: '2027-03-01T17:00:00.000Z',
      end: '2027-03-01T19:00:00.000Z',
    },
    context: {},
  } as unknown as Args)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
})
afterEach(() => {
  vi.useRealTimers()
})

describe.each(['nightlife', 'restaurants', 'hotels', 'getaways'])(
  'a venue (%s) closing out a booking',
  (kind) => {
    it('may cancel until the start, not during it or after', async () => {
      await expect(change('cancelled', '16:59', { kind })).resolves.toBeTruthy()
      await expect(change('cancelled', '17:00', { kind })).rejects.toMatchObject({ status: 403 })
      await expect(change('cancelled', '20:00', { kind })).rejects.toThrow(
        /can no longer be cancelled/,
      )
    })

    it('may mark "did not arrive" from the start, not before', async () => {
      await expect(change('no-show', '16:59', { kind })).rejects.toMatchObject({ status: 400 })
      await expect(change('no-show', '17:00', { kind })).resolves.toBeTruthy()
    })

    it('may still decline a request nobody answered', async () => {
      await expect(change('cancelled', '20:00', { kind, from: 'pending' })).resolves.toBeTruthy()
    })

    it('does not limit the team', async () => {
      await expect(change('cancelled', '20:00', { kind, user: staff })).resolves.toBeTruthy()
    })
  },
)

describe('a guided tour closing out a booking', () => {
  it('is as it was: cancel after the start, "did not arrive" at the end', async () => {
    await expect(change('cancelled', '20:00', { kind: 'guided-tours' })).resolves.toBeTruthy()
    await expect(change('no-show', '17:30', { kind: 'guided-tours' })).rejects.toMatchObject({
      status: 400,
    })
  })
})
