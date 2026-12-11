import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CollectionAfterChangeHook } from 'payload'

/**
 * Who hears about a status change. Only the automatic decline is covered here:
 * the guest must get the "no answer" email, and the venue must get nothing,
 * since it was the venue's request to answer.
 */

const sendBookingOutcome = vi.fn(async () => true)
const sendVenueCancellation = vi.fn(async () => true)
const sendVisitEmail = vi.fn(async () => {})

vi.mock('../lib/booking-email', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/booking-email')>()),
  sendBookingOutcome,
  sendVenueCancellation,
  venueOwnerEmails: vi.fn(async () => ['owner@venue.lb']),
}))
vi.mock('../lib/visit-email', () => ({ sendVisitEmail }))
vi.mock('../lib/report', () => ({ reportError: vi.fn(async () => {}) }))

const { notifyBookingStatus } = await import('./notifyBookingStatus')

type Args = Parameters<CollectionAfterChangeHook>[0]

const booking = {
  id: 1,
  business: 10,
  customer: 5,
  reference: 'ABCD1234',
  start: '2026-10-20T17:00:00.000Z',
  end: '2026-10-20T19:00:00.000Z',
  partySize: 2,
  locale: 'en',
}

const run = (context: Record<string, unknown>, user?: unknown) =>
  notifyBookingStatus({
    operation: 'update',
    doc: { ...booking, status: 'cancelled' },
    previousDoc: { ...booking, status: 'pending' },
    context,
    req: {
      user,
      payload: {
        findByID: vi.fn(async () => ({ email: 'guest@mail.com', name: 'Sami' })),
      },
    },
  } as unknown as Args)

describe('an unanswered request declined automatically', () => {
  beforeEach(() => {
    sendBookingOutcome.mockClear()
    sendVenueCancellation.mockClear()
  })

  it('tells the guest nobody answered, and leaves the venue alone', async () => {
    await run({ autoDeclined: true })
    expect(sendBookingOutcome).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'guest@mail.com', outcome: 'expired' }),
    )
    expect(sendVenueCancellation).not.toHaveBeenCalled()
  })

  // 10 December 2026: a guest house request declined after 24 hours.
  it('passes the answer window on to the expired email', async () => {
    await run({ autoDeclined: true, answerWindowHours: 24 })
    expect(sendBookingOutcome).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'expired', expiredWindowHours: 24 }),
    )
    expect(sendVenueCancellation).not.toHaveBeenCalled()
  })

  it('leaves the window out for a request declined at its start', async () => {
    await run({ autoDeclined: true })
    expect(sendBookingOutcome).toHaveBeenCalledWith(
      expect.not.objectContaining({ expiredWindowHours: expect.anything() }),
    )
  })

  it('still treats a decline by staff as a decline, and tells the venue', async () => {
    await run({}, { id: 1, collection: 'users' })
    expect(sendBookingOutcome).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'declined' }),
    )
    expect(sendVenueCancellation).toHaveBeenCalled()
  })
})

describe('a visit marked completed', () => {
  beforeEach(() => {
    sendBookingOutcome.mockClear()
    sendVisitEmail.mockClear()
    sendVenueCancellation.mockClear()
  })

  const complete = (
    from: string,
    user?: unknown,
    context: Record<string, unknown> = {},
    extra: Record<string, unknown> = {},
  ) =>
    notifyBookingStatus({
      operation: 'update',
      doc: { ...booking, status: 'completed', ...extra },
      previousDoc: { ...booking, status: from },
      context,
      req: {
        user,
        payload: {
          findByID: vi.fn(async ({ collection }: { collection: string }) =>
            collection === 'businesses'
              ? { name: 'Em Sherif' }
              : { email: 'guest@mail.com', name: 'Sami' },
          ),
        },
      },
    } as unknown as Args)

  const owner = { id: 7, collection: 'business-users' }

  it('names the business in the invitation', async () => {
    await complete('confirmed', owner)
    expect(sendBookingOutcome).toHaveBeenCalledWith(
      expect.objectContaining({ businessName: 'Em Sherif' }),
    )
  })

  it('does not invite on an automatic completion (the business marked nothing)', async () => {
    await complete('confirmed', undefined, { autoCompleted: true })
    expect(sendBookingOutcome).not.toHaveBeenCalled()
  })

  it('does not invite a guest who said they did not come', async () => {
    await complete('confirmed', owner, {}, { guestAnswer: 'did-not-come' })
    expect(sendBookingOutcome).not.toHaveBeenCalled()
  })

  it('tells the customer they can now review, when the business marks it', async () => {
    await complete('confirmed', { id: 7, collection: 'business-users' })
    expect(sendBookingOutcome).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'guest@mail.com', outcome: 'completed' }),
    )
  })

  it('sends no completion email for a scan (the scan service sends "recorded")', async () => {
    await complete('confirmed', undefined, { visitConfirmed: true })
    expect(sendBookingOutcome).not.toHaveBeenCalled()
    expect(sendVisitEmail).not.toHaveBeenCalled()
  })

  it('sends nothing for an automatic completion (the job sends "auto")', async () => {
    await complete('confirmed', undefined, { autoCompleted: true })
    expect(sendBookingOutcome).not.toHaveBeenCalled()
    expect(sendVisitEmail).not.toHaveBeenCalled()
  })

  const noShow = (user?: unknown) =>
    notifyBookingStatus({
      operation: 'update',
      doc: { ...booking, status: 'no-show' },
      previousDoc: { ...booking, status: 'confirmed' },
      context: {},
      req: {
        user,
        payload: { findByID: vi.fn(async () => ({ email: 'guest@mail.com', name: 'Sami' })) },
      },
    } as unknown as Args)

  it.each([
    ['an owner', { id: 7, collection: 'business-users' }],
    ['staff', { id: 1, collection: 'users' }],
  ])(
    'emails the guest the no-show kind when %s marks it, and not the venue',
    async (_who, user) => {
      await noShow(user)
      expect(sendVisitEmail).toHaveBeenCalledTimes(1)
      expect(sendVisitEmail).toHaveBeenCalledWith(expect.anything(), 1, 'no-show')
      expect(sendBookingOutcome).not.toHaveBeenCalled()
      expect(sendVenueCancellation).not.toHaveBeenCalled()
    },
  )
})

describe('a decline that carries what the restaurant can offer today', () => {
  beforeEach(() => sendBookingOutcome.mockClear())

  const decline = (subcategories: string[] | undefined, availabilityToday = 'Tables from 22:00') =>
    notifyBookingStatus({
      operation: 'update',
      doc: { ...booking, status: 'cancelled', declineReason: 'Full', availabilityToday },
      previousDoc: { ...booking, status: 'pending' },
      context: {},
      req: {
        user: { id: 7, collection: 'business-users' },
        payload: {
          findByID: vi.fn(async ({ collection }: { collection: string }) =>
            collection === 'businesses'
              ? { name: 'Em Sherif', subcategories }
              : { email: 'guest@mail.com', name: 'Sami' },
          ),
        },
      },
    } as unknown as Args)

  it('passes it to the email for a restaurant', async () => {
    await decline(['restaurants'])
    expect(sendBookingOutcome).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'Full', availability: 'Tables from 22:00' }),
    )
  })

  it('drops it for a hotel or guest house, which behave as before', async () => {
    await decline(['hotels'])
    expect(sendBookingOutcome).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'Full', availability: undefined }),
    )
    sendBookingOutcome.mockClear()
    await decline(['guest-houses'])
    expect(sendBookingOutcome).toHaveBeenCalledWith(
      expect.objectContaining({ availability: undefined }),
    )
  })
})

/**
 * The cancellation notice in the acceptance email (Task 7, B10; hotels and
 * guest houses since Task 12b):
 * the cut-off is the booking's start minus the listing's current notice.
 */
describe('an acceptance at a restaurant with a cancellation notice', () => {
  beforeEach(() => sendBookingOutcome.mockClear())

  const accept = (subcategories: string[], notice: unknown, extra: Record<string, unknown> = {}) =>
    notifyBookingStatus({
      operation: 'update',
      doc: { ...booking, status: 'confirmed', ...extra },
      previousDoc: { ...booking, status: 'pending', ...extra },
      context: {},
      req: {
        user: { id: 7, collection: 'business-users' },
        payload: {
          findByID: vi.fn(async ({ collection }: { collection: string }) =>
            collection === 'businesses'
              ? { name: 'Em Sherif', subcategories, booking: { cancellationNoticeHours: notice } }
              : { email: 'guest@mail.com', name: 'Sami' },
          ),
        },
      },
    } as unknown as Args)

  it('passes the cut-off, start minus the notice', async () => {
    await accept(['restaurants'], 2)
    expect(sendBookingOutcome).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'confirmed',
        cancelUntil: new Date('2026-10-20T15:00:00.000Z'),
      }),
    )
  })

  it('passes none with notice 0 or empty', async () => {
    for (const notice of [0, null]) {
      sendBookingOutcome.mockClear()
      await accept(['restaurants'], notice)
      expect(sendBookingOutcome).toHaveBeenCalledWith(
        expect.objectContaining({ outcome: 'confirmed', cancelUntil: undefined }),
      )
    }
  })

  it('words a restaurant table as a restaurant booking', async () => {
    await accept(['restaurants'], 2)
    expect(sendBookingOutcome).toHaveBeenCalledWith(
      expect.objectContaining({ cancelWording: 'restaurant' }),
    )
  })

  // Flipped in Task 12b: these passed no cut-off (restaurant-only); hotels and
  // guest houses now state it, worded for the property.
  it('passes the cut-off for a hotel, a guest house and a room booking, worded as a stay', async () => {
    await accept(['hotels'], 2)
    await accept(['getaways'], 2)
    await accept(['getaways', 'restaurants'], 2)
    await accept(['hotels', 'restaurants'], 2, { rooms: [{ roomType: 1, count: 1 }] })
    expect(sendBookingOutcome).toHaveBeenCalledTimes(4)
    for (const call of sendBookingOutcome.mock.calls as unknown as [
      { cancelUntil?: Date; cancelWording?: string },
    ][]) {
      expect(call[0].cancelUntil).toEqual(new Date('2026-10-20T15:00:00.000Z'))
      expect(call[0].cancelWording).toBe('stay')
    }
  })

  it('passes none for a hotel or guest house with notice 0 or empty', async () => {
    for (const kinds of [['hotels'], ['getaways']]) {
      for (const notice of [0, null]) {
        sendBookingOutcome.mockClear()
        await accept(kinds, notice)
        expect(sendBookingOutcome).toHaveBeenCalledWith(
          expect.objectContaining({ outcome: 'confirmed', cancelUntil: undefined }),
        )
      }
    }
  })

  it('passes none for any other kind of place', async () => {
    await accept(['guided-tours'], 2)
    expect(sendBookingOutcome).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'confirmed', cancelUntil: undefined }),
    )
  })
})

/**
 * Final review: an acceptance after the cut-off has passed (minor), and the
 * restaurant duration tag in the acceptance (PRD B3).
 */
describe('an acceptance: past cut-off and the duration tag', () => {
  beforeEach(() => sendBookingOutcome.mockClear())

  const accept = (
    subcategories: string[],
    extra: Record<string, unknown> = {},
    notice: unknown = 2,
  ) =>
    notifyBookingStatus({
      operation: 'update',
      doc: { ...booking, status: 'confirmed', ...extra },
      previousDoc: { ...booking, status: 'pending', ...extra },
      context: {},
      req: {
        user: { id: 7, collection: 'business-users' },
        payload: {
          findByID: vi.fn(async ({ collection }: { collection: string }) =>
            collection === 'businesses'
              ? { name: 'Em Sherif', subcategories, booking: { cancellationNoticeHours: notice } }
              : { email: 'guest@mail.com', name: 'Sami' },
          ),
        },
      },
    } as unknown as Args)

  const written = async () => {
    const { bookingOutcomeContent } = await import('../lib/booking-email')
    const calls = sendBookingOutcome.mock.calls as unknown as [Record<string, unknown>][]
    const args = calls[calls.length - 1]![0]
    return bookingOutcomeContent(args as never).text
  }

  it('says online cancellation has closed, not "free until" a time already gone', async () => {
    // The booking is on 20 October 2026; its cut-off has long passed.
    await accept(['restaurants'])
    const text = await written()
    expect(text).not.toContain('Free cancellation')
    expect(text).toContain('Online cancellation has closed')
  })

  it('words a passed cut-off for a stay without "free"', async () => {
    await accept(['hotels'])
    const text = await written()
    expect(text).toContain('please contact the property')
    expect(text).not.toMatch(/free/i)
  })

  it('still states a cut-off that is ahead', async () => {
    await accept(['restaurants'], {
      start: '2099-10-20T17:00:00.000Z',
      end: '2099-10-20T19:00:00.000Z',
    })
    expect(await written()).toMatch(/Free cancellation until/)
  })

  it("passes a restaurant table's duration tag; unset is two hours", async () => {
    await accept(['restaurants'], { durationMode: 'open' })
    expect(sendBookingOutcome).toHaveBeenLastCalledWith(
      expect.objectContaining({ heldFor: 'open' }),
    )
    await accept(['restaurants'])
    expect(sendBookingOutcome).toHaveBeenLastCalledWith(expect.objectContaining({ heldFor: '2h' }))
    expect(await written()).toContain('Your table is held for 2 hours.')
  })

  it('passes no tag for hotels, guest houses and room bookings', async () => {
    await accept(['hotels'])
    await accept(['getaways'])
    await accept(['hotels', 'restaurants'], { rooms: [{ roomType: 1, count: 1 }] })
    for (const call of sendBookingOutcome.mock.calls as unknown as [{ heldFor?: string }][]) {
      expect(call[0].heldFor).toBeUndefined()
    }
  })
})
