import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import { bookingRequestSchema } from '@vardenia/core'
import { createBooking } from './booking-service'

/**
 * The cancellation notice on the booking outcome (Task 12b), for the guest's
 * confirmation email: a hotel room booking, a hotel without room types and a
 * guest house carry the listing's notice and the 'stay' wording; any other
 * notice of 0 or empty carries none (as before). Every other kind of place
 * cannot be booked today (core BOOKING_COMING_SOON_KINDS); the kind gate
 * itself is core cancelNoticeFor's, tested there and in the guard.
 */

const NOW = new Date('2026-12-01T08:00:00.000Z')
const DAY = 86_400_000
const from = new Date(NOW.getTime() + 3 * DAY)

const harness = (business: Record<string, unknown>, roomTypes: Record<string, unknown>[] = []) => {
  const create = vi.fn(async () => ({ id: 3, reference: 'REF00001', status: 'pending' }))
  const find = vi.fn(async (args: { collection: string }) => {
    if (args.collection === 'room-types') return { docs: roomTypes, totalDocs: roomTypes.length }
    if (args.collection === 'room-availability') {
      const docs = roomTypes.map((type, i) => ({
        id: i + 1,
        roomType: type.id,
        startsOn: '2026-01-01',
        endsOn: '2027-12-31',
        rooms: 5,
      }))
      return { docs, totalDocs: docs.length }
    }
    return { docs: [], totalDocs: 0 }
  })
  const count = vi.fn(async () => ({ totalDocs: 0 }))
  return {
    payload: { findByID: vi.fn(async () => business), find, count, create } as unknown as Payload,
  }
}

const request = (nights: number, extra: Record<string, unknown> = {}) =>
  bookingRequestSchema.parse({
    business: 20,
    start: from.toISOString(),
    end: new Date(from.getTime() + nights * DAY).toISOString(),
    partySize: 2,
    locale: 'en',
    ...extra,
  })

const listing = (
  subcategories: string[],
  notice: unknown,
  extra: Record<string, unknown> = {},
) => ({
  id: 20,
  name: 'Somewhere',
  _status: 'published',
  subcategories,
  booking: { enabled: true, capacity: 5, cancellationNoticeHours: notice },
  ...extra,
})

const roomType = {
  id: 3,
  business: 20,
  name: 'Deluxe Twin',
  rooms: 5,
  sleepsAdults: 2,
  active: true,
  options: [
    { id: 'ro', breakfast: false, cancellation: 'free', payment: 'at-property', price: 100 },
  ],
}

const stay = { stay: { nightlyPrice: 150, includedGuests: 2, maxGuests: 6 } }

const book = (
  business: Record<string, unknown>,
  types: Record<string, unknown>[] = [],
  extra = {},
) =>
  createBooking({
    payload: harness(business, types).payload,
    request: request(2, extra),
    customerId: 5,
    now: NOW,
  })

const rooms = { rooms: [{ roomType: 3, count: 1, option: 'ro' }] }

describe('the cancellation notice on the outcome', () => {
  it('carries it for a hotel room booking, worded as a stay', async () => {
    const outcome = await book(listing(['hotels'], 24), [roomType], rooms)
    expect(outcome).toMatchObject({ ok: true, cancelNoticeHours: 24, cancelWording: 'stay' })
  })

  it('carries it for a hotel without room types', async () => {
    const outcome = await book(listing(['hotels'], 24))
    expect(outcome).toMatchObject({ ok: true, cancelNoticeHours: 24, cancelWording: 'stay' })
  })

  it('carries it for a guest house', async () => {
    const outcome = await book(listing(['getaways'], 48, stay))
    expect(outcome).toMatchObject({ ok: true, cancelNoticeHours: 48, cancelWording: 'stay' })
  })

  // 10 December 2026: the owner has 24 hours to answer a guest house request.
  it('gives a guest house request the 24-hour answer window, and a hotel none', async () => {
    const stayOutcome = await book(listing(['getaways'], 48, stay))
    expect(stayOutcome).toMatchObject({ ok: true, status: 'pending', answerWithinHours: 24 })
    const hotelOutcome = await book(listing(['hotels'], 24))
    expect(hotelOutcome).not.toHaveProperty('answerWithinHours')
  })

  it.each([[0], [null], [undefined]])('carries none for notice %j, as before', async (notice) => {
    for (const outcome of [
      await book(listing(['hotels'], notice), [roomType], rooms),
      await book(listing(['getaways'], notice, stay)),
    ]) {
      expect(outcome.ok).toBe(true)
      expect(outcome).not.toHaveProperty('cancelNoticeHours')
    }
  })
})
