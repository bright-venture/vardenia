import { describe, expect, it } from 'vitest'
import {
  checkRoomRequest,
  roomsBlockedOnNight,
  roomsOversold,
  hotelHasSpace,
  nightlyFree,
  roomStayInterval,
  roomsLeft,
  stayNights,
  typeMatches,
  type ExistingRoomBooking,
  type RoomTypeInventory,
} from './room-availability'

const RULES = { enabled: true, minDurationMinutes: 1440, maxDurationMinutes: 1440 * 30 }
const NOW = new Date('2026-12-01T09:00:00Z')

const twin: RoomTypeInventory = {
  id: 1,
  name: 'Deluxe Twin',
  rooms: 2,
  sleepsAdults: 2,
  kind: 'room',
  views: ['city'],
  options: [
    { id: 'a', breakfast: false, cancellation: 'non-refundable' },
    { id: 'b', breakfast: true, cancellation: 'free' },
  ],
}
const suite: RoomTypeInventory = {
  id: 2,
  name: 'Sea Suite',
  rooms: 1,
  sleepsAdults: 2,
  sleepsChildren: 1,
  kind: 'suite',
  views: ['sea'],
  options: [{ id: 'c', breakfast: false, cancellation: 'free' }],
}

const stay = (date: string, nights: number) => roomStayInterval(date, nights, RULES)!

const booked = (
  date: string,
  nights: number,
  lines: { roomType: number; count: number }[],
): ExistingRoomBooking => ({
  ...stay(date, nights),
  status: 'confirmed',
  lines,
})

describe('nights', () => {
  it('holds the arrival night up to the night before departure', () => {
    const { start, end } = stay('2026-12-24', 2)
    expect(stayNights(start, end)).toEqual(['2026-12-24', '2026-12-25'])
  })

  it('uses the hotel check-in and check-out times', () => {
    const interval = roomStayInterval('2026-12-24', 1, {
      checkInTime: '14:00',
      checkOutTime: '12:00',
    })!
    expect(interval.start.toISOString()).toBe('2026-12-24T12:00:00.000Z')
    expect(interval.end.toISOString()).toBe('2026-12-25T10:00:00.000Z')
  })
})

describe('rooms left', () => {
  it('counts the busiest night of the stay', () => {
    const existing = [booked('2026-12-25', 1, [{ roomType: 1, count: 2 }])]
    expect(roomsLeft(twin, existing, stay('2026-12-24', 1))).toBe(2)
    expect(roomsLeft(twin, existing, stay('2026-12-24', 2))).toBe(0)
  })

  it('frees the room on the morning a guest leaves', () => {
    const existing = [booked('2026-12-23', 1, [{ roomType: 1, count: 2 }])]
    expect(roomsLeft(twin, existing, stay('2026-12-24', 1))).toBe(2)
  })

  it('ignores cancelled bookings and other room types', () => {
    const existing: ExistingRoomBooking[] = [
      { ...booked('2026-12-24', 1, [{ roomType: 1, count: 2 }]), status: 'cancelled' },
      booked('2026-12-24', 1, [{ roomType: 2, count: 1 }]),
    ]
    expect(roomsLeft(twin, existing, stay('2026-12-24', 1))).toBe(2)
  })
})

describe('a room request', () => {
  const check = (
    lines: { roomType: number; count: number; option?: string }[],
    guests: number,
    existing: ExistingRoomBooking[] = [],
  ) =>
    checkRoomRequest({
      rules: RULES,
      types: [twin, suite],
      existing,
      request: { interval: stay('2026-12-24', 2), guests, lines },
      now: NOW,
    })

  it('books rooms of several types at once', () => {
    expect(
      check(
        [
          { roomType: 1, count: 2, option: 'b' },
          { roomType: 2, count: 1 },
        ],
        6,
      ),
    ).toEqual({ ok: true })
  })

  it('refuses more rooms than are left', () => {
    const existing = [booked('2026-12-25', 1, [{ roomType: 1, count: 1 }])]
    expect(check([{ roomType: 1, count: 2 }], 2, existing)).toMatchObject({
      ok: false,
      reason: 'rooms-full',
    })
  })

  it('refuses a party the rooms cannot sleep', () => {
    expect(check([{ roomType: 1, count: 1 }], 3)).toMatchObject({
      ok: false,
      reason: 'rooms-too-small',
    })
  })

  it('refuses a room type or option the hotel does not offer', () => {
    expect(check([{ roomType: 9, count: 1 }], 1)).toMatchObject({ reason: 'room-unknown' })
    expect(check([{ roomType: 1, count: 1, option: 'zz' }], 1)).toMatchObject({
      reason: 'room-unknown',
    })
  })

  it('refuses no rooms at all', () => {
    expect(check([], 2)).toMatchObject({ reason: 'no-rooms-chosen' })
  })

  it('applies the hotel closed dates, not opening hours', () => {
    expect(
      checkRoomRequest({
        rules: RULES,
        closures: [{ startsOn: '2026-12-25', endsOn: '2026-12-25' }],
        types: [twin],
        existing: [],
        request: { interval: stay('2026-12-24', 2), guests: 2, lines: [{ roomType: 1, count: 1 }] },
        now: NOW,
      }),
    ).toMatchObject({ ok: false, reason: 'closed-period' })
  })

  describe('a closure inside a multi-night stay', () => {
    const withClosure = (startsOn: string, endsOn: string, date: string, nights: number) =>
      checkRoomRequest({
        rules: RULES,
        closures: [{ startsOn, endsOn }],
        types: [twin],
        existing: [],
        request: { interval: stay(date, nights), guests: 2, lines: [{ roomType: 1, count: 1 }] },
        now: NOW,
      })

    it('refuses a stay that starts before the closure and runs through it', () => {
      // Nights of the 10th, 11th, 12th; the 11th is shut.
      expect(withClosure('2026-12-11', '2026-12-11', '2026-12-10', 3)).toMatchObject({
        ok: false,
        reason: 'closed-period',
      })
    })

    it('refuses a stay that starts on the first closed day', () => {
      expect(withClosure('2026-12-10', '2026-12-12', '2026-12-10', 2)).toMatchObject({
        ok: false,
        reason: 'closed-period',
      })
    })

    it('allows leaving on the first day of a closure (check-out is not a night)', () => {
      // Nights of the 10th and 11th; check-out is on the 12th, the closed day.
      expect(withClosure('2026-12-12', '2026-12-14', '2026-12-10', 2)).toEqual({ ok: true })
    })

    it('allows arriving on the day after a closure ends', () => {
      expect(withClosure('2026-12-08', '2026-12-09', '2026-12-10', 2)).toEqual({ ok: true })
    })
  })
})

describe('filters', () => {
  it('needs breakfast and free cancellation on the same option', () => {
    expect(typeMatches(twin, { breakfast: true, freeCancellation: true })).toBe(true)
    expect(
      typeMatches(
        {
          ...twin,
          options: [
            { id: 'x', breakfast: true, cancellation: 'non-refundable' },
            { id: 'y', cancellation: 'free' },
          ],
        },
        { breakfast: true, freeCancellation: true },
      ),
    ).toBe(false)
  })

  it('needs the sea view and the breakfast on the same room type', () => {
    const interval = stay('2026-12-24', 1)
    expect(
      hotelHasSpace(
        [twin, suite],
        [],
        interval,
        { guests: 2, rooms: 1 },
        { view: 'sea', breakfast: true },
      ),
    ).toBe(false)
    expect(
      hotelHasSpace([twin, suite], [], interval, { guests: 2, rooms: 1 }, { view: 'sea' }),
    ).toBe(true)
  })

  it('needs enough rooms of one type for the party', () => {
    const interval = stay('2026-12-24', 1)
    expect(hotelHasSpace([twin, suite], [], interval, { guests: 4, rooms: 2 })).toBe(true)
    expect(hotelHasSpace([twin, suite], [], interval, { guests: 5, rooms: 2 })).toBe(false)
  })
})

describe('a hotel whose rules were set up for sittings', () => {
  it('still takes a night', () => {
    expect(
      checkRoomRequest({
        rules: { enabled: true, minDurationMinutes: 60, maxDurationMinutes: 120 },
        types: [twin],
        existing: [],
        request: { interval: stay('2026-12-24', 1), guests: 2, lines: [{ roomType: 1, count: 1 }] },
        now: NOW,
      }),
    ).toEqual({ ok: true })
  })
})

describe('open dates (closed until the hotel opens them)', () => {
  const withPeriods = (periods: RoomTypeInventory['periods']): RoomTypeInventory => ({
    ...twin,
    rooms: 5,
    periods,
  })

  it('is closed on nights no period covers', () => {
    expect(roomsLeft(withPeriods([]), [], stay('2026-12-13', 1))).toBe(0)
  })

  it('sells the rooms the period opens, night by night', () => {
    const type = withPeriods([{ id: 1, startsOn: '2026-12-13', endsOn: '2026-12-19', rooms: 5 }])
    const existing = [booked('2026-12-13', 1, [{ roomType: 1, count: 1 }])]
    expect(roomsLeft(type, existing, stay('2026-12-13', 7))).toBe(4)
    expect(nightlyFree(type, existing, stay('2026-12-13', 3))).toEqual([
      { night: '2026-12-13', free: 4 },
      { night: '2026-12-14', free: 5 },
      { night: '2026-12-15', free: 5 },
    ])
    // The 20th is not open, so a stay through it is not available.
    expect(roomsLeft(type, existing, stay('2026-12-14', 7))).toBe(0)
  })

  it('lets the last-saved period win, so 0 closes nights inside a season', () => {
    const type = withPeriods([
      { id: 1, startsOn: '2026-12-01', endsOn: '2026-12-31', rooms: 5 },
      { id: 2, startsOn: '2026-12-24', endsOn: '2026-12-25', rooms: 0 },
    ])
    expect(roomsLeft(type, [], stay('2026-12-20', 2))).toBe(5)
    expect(roomsLeft(type, [], stay('2026-12-23', 2))).toBe(0)
  })

  it('never sells more than the room type has', () => {
    const type = withPeriods([{ id: 1, startsOn: '2026-12-01', endsOn: '2026-12-31', rooms: 9 }])
    expect(roomsLeft(type, [], stay('2026-12-10', 1))).toBe(5)
  })
})

describe('adults and children (18 November 2026)', () => {
  const family: RoomTypeInventory = {
    ...suite,
    id: 7,
    rooms: 3,
    sleepsAdults: 2,
    sleepsChildren: 2,
  }
  const interval = stay('2026-12-24', 1)

  it('fits two adults and two children in one family room', () => {
    expect(hotelHasSpace([family], [], interval, { guests: 4, adults: 2, rooms: 1 })).toBe(true)
  })

  it('does not fit four adults in it: children places are not adult places', () => {
    expect(hotelHasSpace([family], [], interval, { guests: 4, adults: 4, rooms: 1 })).toBe(false)
    expect(
      checkRoomRequest({
        rules: RULES,
        types: [family],
        existing: [],
        request: { interval, guests: 4, adults: 4, lines: [{ roomType: 7, count: 1 }] },
        now: NOW,
      }),
    ).toMatchObject({ ok: false, reason: 'rooms-too-small' })
  })

  it('takes four adults in two of them', () => {
    expect(hotelHasSpace([family], [], interval, { guests: 4, adults: 4, rooms: 2 })).toBe(true)
  })
})

describe('rooms the hotel blocked for bookings made elsewhere', () => {
  const open = { startsOn: '2026-12-01', endsOn: '2026-12-31', rooms: 5 }
  const withBlocks = (blocks: { startsOn: string; endsOn: string; rooms: number }[]) => ({
    ...twin,
    rooms: 5,
    periods: [open],
    blocks,
  })
  const ask = (
    type: ReturnType<typeof withBlocks>,
    rooms: number,
    existing: ExistingRoomBooking[] = [],
  ) =>
    checkRoomRequest({
      rules: RULES,
      types: [type],
      existing,
      request: {
        interval: stay('2026-12-10', 2),
        guests: 2 * rooms,
        lines: [{ roomType: 1, count: rooms }],
      },
      now: NOW,
    })

  it('takes the blocked rooms off every night they cover', () => {
    const type = withBlocks([{ startsOn: '2026-12-10', endsOn: '2026-12-11', rooms: 2 }])
    expect(roomsBlockedOnNight(type, '2026-12-10')).toBe(2)
    expect(roomsBlockedOnNight(type, '2026-12-12')).toBe(0)
    expect(roomsLeft(type, [], stay('2026-12-10', 2))).toBe(3)
    expect(ask(type, 3)).toEqual({ ok: true })
    expect(ask(type, 4)).toMatchObject({ ok: false, reason: 'rooms-full', detail: { left: 3 } })
  })

  it('adds blocks up, and counts them with the guests bookings', () => {
    const type = withBlocks([
      { startsOn: '2026-12-10', endsOn: '2026-12-10', rooms: 1 },
      { startsOn: '2026-12-10', endsOn: '2026-12-11', rooms: 1 },
    ])
    expect(
      roomsLeft(
        type,
        [booked('2026-12-10', 2, [{ roomType: 1, count: 1 }])],
        stay('2026-12-10', 2),
      ),
    ).toBe(2)
  })

  it('does not hold a night the block does not cover', () => {
    const type = withBlocks([{ startsOn: '2026-12-10', endsOn: '2026-12-10', rooms: 5 }])
    expect(roomsLeft(type, [], stay('2026-12-11', 1))).toBe(5)
    expect(roomsLeft(type, [], stay('2026-12-10', 1))).toBe(0)
  })

  it('says how many rooms the hotel is over-sold by', () => {
    const type = withBlocks([{ startsOn: '2026-12-10', endsOn: '2026-12-11', rooms: 2 }])
    const sold = [booked('2026-12-10', 2, [{ roomType: 1, count: 4 }])]
    expect(roomsOversold(type, sold, '2026-12-10', '2026-12-11')).toBe(1)
    expect(roomsOversold(type, [], '2026-12-10', '2026-12-11')).toBe(0)
  })
})
