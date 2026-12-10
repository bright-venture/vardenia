import { describe, expect, it } from 'vitest'
import {
  MAX_SEATING_AREAS,
  SEATING_AREA_KEYS,
  areaCapacityVerdict,
  canHaveSeatingAreas,
  maxConcurrent,
  resolveSeatingArea,
  seatingAreaKey,
  seatingAreaShrinkProblem,
  seatingAreasOf,
  seatingAreasProblem,
  type CapacityRow,
} from './seating'
import { PARTNER_EDITABLE_FIELDS } from './partner-fields'
import { bookingRequestSchema, availabilityQuerySchema } from './booking-request'

/**
 * Restaurant seating areas (Task 8, 20 November 2026).
 */

const at = (h: number) => new Date(Date.UTC(2026, 11, 3, h))

describe('the area key', () => {
  it.each([
    [{ setting: 'indoor', smoking: false }, 'indoor'],
    [{ setting: 'indoor', smoking: true }, 'indoor-smoking'],
    [{ setting: 'outdoor' }, 'outdoor'],
    [{ setting: 'outdoor', smoking: true }, 'outdoor-smoking'],
    [{ setting: 'roof', smoking: true }, null],
    [{}, null],
  ])('%j -> %s', (row, key) => {
    expect(seatingAreaKey(row as never)).toBe(key)
  })

  it('has exactly four keys', () => {
    expect(SEATING_AREA_KEYS).toEqual(['indoor', 'indoor-smoking', 'outdoor', 'outdoor-smoking'])
    expect(MAX_SEATING_AREAS).toBe(20)
  })
})

describe('which listings may have seating areas', () => {
  it('restaurants only', () => {
    expect(canHaveSeatingAreas(['restaurants'])).toBe(true)
    expect(canHaveSeatingAreas(['hotels', 'restaurants'])).toBe(true)
    for (const kinds of [['hotels'], ['getaways'], ['cafes'], [], ['getaways', 'restaurants']]) {
      expect(canHaveSeatingAreas(kinds), kinds.join()).toBe(false)
    }
  })
})

describe('seatingAreasProblem', () => {
  const ok = [
    { setting: 'indoor', smoking: false, tables: 10 },
    { setting: 'outdoor', smoking: true, tables: 4, label: 'Terrace' },
  ]

  it('accepts areas on a restaurant, and none anywhere', () => {
    expect(seatingAreasProblem({ subcategories: ['restaurants'], areas: ok })).toBeNull()
    expect(seatingAreasProblem({ subcategories: ['hotels'], areas: [] })).toBeNull()
    expect(seatingAreasProblem({ subcategories: ['cafes'], areas: null })).toBeNull()
  })

  it.each([['hotels'], ['getaways'], ['cafes']])('refuses areas on %s', (kind) => {
    expect(seatingAreasProblem({ subcategories: [kind], areas: ok })).toMatch(
      /only for restaurants/,
    )
  })

  it('accepts several areas of the same kind', () => {
    expect(
      seatingAreasProblem({
        subcategories: ['restaurants'],
        areas: [
          { setting: 'indoor', label: 'Hall' },
          { setting: 'indoor', label: 'Library' },
          { setting: 'indoor', smoking: true },
        ],
      }),
    ).toBeNull()
  })

  /*
   * Restaurant booking (4 December 2026, plan Task 4): a restaurant has no
   * capacity, so it no longer gives a number of tables, and the number is no
   * longer checked. Areas exist only on restaurants (canHaveSeatingAreas), so
   * this used to refuse `tables` 0, 2.5, -1 and a missing number; only the
   * setting is still checked.
   */
  it.each([[{ setting: 'roof' }], [{ setting: 'roof', tables: 2 }], [{ tables: 2 }], [null]])(
    'refuses a bad row %j',
    (row) => {
      expect(seatingAreasProblem({ subcategories: ['restaurants'], areas: [row] })).toMatch(
        /indoor or outdoor/,
      )
    },
  )

  it.each([
    [{ setting: 'indoor' }],
    [{ setting: 'indoor', tables: null }],
    [{ setting: 'outdoor', smoking: true, label: 'Terrace' }],
    [{ setting: 'indoor', tables: 10 }],
    [{ setting: 'indoor', tables: 0 }],
    [{ setting: 'indoor', tables: 2.5 }],
  ])('accepts a restaurant row whatever its tables, even none: %j', (row) => {
    expect(seatingAreasProblem({ subcategories: ['restaurants'], areas: [row] })).toBeNull()
  })

  it('still refuses areas without tables on any other kind of place', () => {
    for (const kind of ['hotels', 'getaways', 'cafes']) {
      expect(
        seatingAreasProblem({ subcategories: [kind], areas: [{ setting: 'indoor' }] }),
      ).toMatch(/only for restaurants/)
    }
  })

  it('refuses more rows than the limit', () => {
    const areas = Array.from({ length: MAX_SEATING_AREAS + 1 }, () => ({
      setting: 'indoor',
      tables: 1,
    }))
    expect(seatingAreasProblem({ subcategories: ['restaurants'], areas })).toMatch(
      new RegExp(String(MAX_SEATING_AREAS)),
    )
  })
})

describe('seatingAreasOf', () => {
  it('reads the valid rows as areas with their key', () => {
    expect(
      seatingAreasOf({
        subcategories: ['restaurants'],
        seatingAreas: [
          { id: 'a', setting: 'indoor', smoking: false, tables: 10, label: 'Hall' },
          { id: 'b', setting: 'outdoor', smoking: true, tables: 3 },
          { id: 'c', setting: 'roof', tables: 2 },
        ],
      }),
    ).toEqual([
      {
        key: 'indoor',
        kind: 'indoor',
        setting: 'indoor',
        smoking: false,
        tables: 10,
        label: 'Hall',
      },
      {
        key: 'outdoor-smoking',
        kind: 'outdoor-smoking',
        setting: 'outdoor',
        smoking: true,
        tables: 3,
        label: null,
      },
    ])
  })

  /*
   * Task 4: an area without a usable number of tables is still an area
   * (before, a row with `tables: 0` was skipped; a row without tables could
   * not be saved). Old whole numbers are read as they were.
   */
  it('keeps an area without tables, its number empty', () => {
    expect(
      seatingAreasOf({
        subcategories: ['restaurants'],
        seatingAreas: [
          { setting: 'indoor' },
          { setting: 'outdoor', tables: 0 },
          { setting: 'outdoor', smoking: true, tables: null, label: 'Terrace' },
          { setting: 'indoor', smoking: true, tables: 6 },
        ],
      }),
    ).toEqual([
      {
        key: 'indoor',
        kind: 'indoor',
        setting: 'indoor',
        smoking: false,
        tables: null,
        label: null,
      },
      {
        key: 'outdoor',
        kind: 'outdoor',
        setting: 'outdoor',
        smoking: false,
        tables: null,
        label: null,
      },
      {
        key: 'outdoor-smoking',
        kind: 'outdoor-smoking',
        setting: 'outdoor',
        smoking: true,
        tables: null,
        label: 'Terrace',
      },
      {
        key: 'indoor-smoking',
        kind: 'indoor-smoking',
        setting: 'indoor',
        smoking: true,
        tables: 6,
        label: null,
      },
    ])
  })

  it('lists every row as its own area: the first of a kind keeps the kind as key, the rest add their row id', () => {
    const areas = seatingAreasOf({
      subcategories: ['restaurants'],
      seatingAreas: [
        { id: 'a', setting: 'indoor', label: 'Hall' },
        { id: 'b', setting: 'indoor', label: 'Library' },
        { id: 'c', setting: 'indoor' },
        { id: 'd', setting: 'outdoor' },
      ],
    })
    expect(areas.map((area) => [area.key, area.kind, area.label])).toEqual([
      ['indoor', 'indoor', 'Hall'],
      ['indoor:b', 'indoor', 'Library'],
      ['indoor:c', 'indoor', null],
      ['outdoor', 'outdoor', null],
    ])
  })

  it('resolves an exact key, else the first area of that kind, else refuses', () => {
    const areas = seatingAreasOf({
      subcategories: ['restaurants'],
      seatingAreas: [
        { id: 'a', setting: 'indoor' },
        { id: 'b', setting: 'indoor' },
      ],
    })
    expect(resolveSeatingArea(areas, 'indoor:b')).toMatchObject({
      ok: true,
      area: { key: 'indoor:b' },
    })
    expect(resolveSeatingArea(areas, 'indoor:gone')).toMatchObject({
      ok: true,
      area: { key: 'indoor' },
    })
    expect(resolveSeatingArea(areas, 'outdoor')).toEqual({ ok: false, reason: 'area-unknown' })
  })

  it('ignores areas stored on a listing that is not a restaurant', () => {
    expect(
      seatingAreasOf({
        subcategories: ['hotels'],
        seatingAreas: [{ setting: 'indoor', tables: 4 }],
      }),
    ).toEqual([])
  })
})

describe('resolveSeatingArea', () => {
  const areas = seatingAreasOf({
    subcategories: ['restaurants'],
    seatingAreas: [
      { setting: 'indoor', tables: 10 },
      { setting: 'outdoor', smoking: true, tables: 2 },
    ],
  })

  it('needs no area where none are defined, and drops one that is sent', () => {
    expect(resolveSeatingArea([], undefined)).toEqual({ ok: true, area: null })
    expect(resolveSeatingArea([], 'indoor')).toEqual({ ok: true, area: null })
  })

  it('requires an area where they are defined', () => {
    expect(resolveSeatingArea(areas, undefined)).toEqual({ ok: false, reason: 'area-required' })
    expect(resolveSeatingArea(areas, '')).toEqual({ ok: false, reason: 'area-required' })
  })

  it('refuses an area the listing does not have', () => {
    expect(resolveSeatingArea(areas, 'outdoor')).toEqual({ ok: false, reason: 'area-unknown' })
    expect(resolveSeatingArea(areas, 'rooftop')).toEqual({ ok: false, reason: 'area-unknown' })
  })

  it('returns the area asked for', () => {
    const found = resolveSeatingArea(areas, 'outdoor-smoking')
    expect(found).toMatchObject({ ok: true, area: { key: 'outdoor-smoking', tables: 2 } })
  })
})

describe('maxConcurrent', () => {
  it('counts the most bookings held at one instant, half-open', () => {
    expect(maxConcurrent([])).toBe(0)
    expect(
      maxConcurrent([
        { start: at(18), end: at(20) },
        { start: at(20), end: at(22) },
      ]),
    ).toBe(1)
    expect(
      maxConcurrent([
        { start: at(18), end: at(21) },
        { start: at(19), end: at(20) },
        { start: at(19), end: at(22) },
        { start: at(21), end: at(23) },
      ]),
    ).toBe(3)
  })
})

describe('seatingAreaShrinkProblem (removing or shrinking an area with bookings)', () => {
  const before = [
    { setting: 'indoor', tables: 5 },
    { setting: 'outdoor', smoking: true, tables: 3 },
  ]
  const bookings = [
    { area: 'outdoor-smoking', start: at(18), end: at(20) },
    { area: 'outdoor-smoking', start: at(19), end: at(21) },
    { area: 'indoor', start: at(19), end: at(21) },
    { area: null, start: at(19), end: at(21) },
  ]

  it('allows a change no upcoming booking needs', () => {
    expect(
      seatingAreaShrinkProblem({
        before,
        after: [
          { setting: 'indoor', tables: 1 },
          { setting: 'outdoor', smoking: true, tables: 2 },
        ],
        bookings,
      }),
    ).toBeNull()
    expect(seatingAreaShrinkProblem({ before, after: [], bookings: [] })).toBeNull()
  })

  it('refuses removing an area with an upcoming booking', () => {
    const problem = seatingAreaShrinkProblem({
      before,
      after: [{ setting: 'indoor', tables: 5 }],
      bookings,
    })
    expect(problem).toMatch(/Outdoor, smoking/)
    expect(problem).toMatch(/upcoming bookings/)
  })

  it('refuses fewer tables than the bookings already held at one time', () => {
    const problem = seatingAreaShrinkProblem({
      before,
      after: [
        { setting: 'indoor', tables: 5 },
        { setting: 'outdoor', smoking: true, tables: 1 },
      ],
      bookings,
    })
    expect(problem).toMatch(/at least 2 tables/)
  })

  it('never asks for tables an area has no number for (Task 4: restaurants give none)', () => {
    expect(
      seatingAreaShrinkProblem({
        before,
        after: [{ setting: 'indoor' }, { setting: 'outdoor', smoking: true }],
        bookings,
      }),
    ).toBeNull()
  })

  it('treats moving an area to smoking as removing the old one', () => {
    const problem = seatingAreaShrinkProblem({
      before,
      after: [
        { setting: 'indoor', smoking: true, tables: 5 },
        { setting: 'outdoor', smoking: true, tables: 3 },
      ],
      bookings,
    })
    expect(problem).toMatch(/Indoor/)
  })
})

/**
 * The rule the database trigger applies (apps/web/src/migrations-sql/
 * seating-capacity-trigger.sql), as a pure function. Kept in step with the SQL
 * by hand: every branch of the trigger has a row here.
 */
describe('areaCapacityVerdict (the trigger rule)', () => {
  const row = (over: Partial<CapacityRow> = {}): CapacityRow => ({
    id: 0,
    area: null,
    status: 'confirmed',
    roomCount: 0,
    start: at(19),
    end: at(21),
    ...over,
  })
  const listing = (
    areas: { setting: string; smoking?: boolean; tables: number }[],
    capacity = 2,
  ) => ({
    capacity,
    areas,
  })

  it('ignores a booking that does not occupy, and a room booking', () => {
    expect(
      areaCapacityVerdict(listing([], 1), row({ status: 'cancelled' }), [row({ id: 1 })]),
    ).toBe('ok')
    expect(areaCapacityVerdict(listing([], 1), row({ roomCount: 2 }), [row({ id: 1 })])).toBe('ok')
  })

  it('a listing without areas: exactly today, every non-room booking against capacity', () => {
    const others = [row({ id: 1 }), row({ id: 2, area: 'indoor' })]
    expect(areaCapacityVerdict(listing([], 2), row(), others)).toBe('full')
    expect(areaCapacityVerdict(listing([], 3), row(), others)).toBe('ok')
    // Half-open: one ending when this starts is no conflict.
    expect(
      areaCapacityVerdict(listing([], 1), row(), [row({ id: 1, start: at(17), end: at(19) })]),
    ).toBe('ok')
    // Not counting itself on an update.
    expect(areaCapacityVerdict(listing([], 1), row({ id: 1 }), [row({ id: 1 })])).toBe('ok')
  })

  it('an area booking counts only bookings of the same area, against its tables', () => {
    const l = listing(
      [
        { setting: 'indoor', tables: 2 },
        { setting: 'outdoor', tables: 1 },
      ],
      1,
    )
    const others = [row({ id: 1, area: 'indoor' }), row({ id: 2, area: 'outdoor' }), row({ id: 3 })]
    expect(areaCapacityVerdict(l, row({ area: 'indoor' }), others)).toBe('ok')
    expect(areaCapacityVerdict(l, row({ area: 'outdoor' }), others)).toBe('full')
    expect(
      areaCapacityVerdict(l, row({ area: 'indoor' }), [...others, row({ id: 4, area: 'indoor' })]),
    ).toBe('full')
  })

  it('refuses an area the listing does not have', () => {
    expect(
      areaCapacityVerdict(
        listing([{ setting: 'indoor', tables: 5 }]),
        row({ area: 'outdoor' }),
        [],
      ),
    ).toBe('no-area')
    expect(areaCapacityVerdict(listing([]), row({ area: 'indoor' }), [])).toBe('no-area')
  })

  /*
   * Task 4: the area branch, as the SQL reads it: min() of no number is NULL,
   * which raises "not offered here". A restaurant never reaches it any more
   * (migration 20261205_100000_restaurant_booking returns first).
   */
  it('an area with no number of tables is not counted against, as in the SQL', () => {
    expect(
      areaCapacityVerdict(
        { capacity: 1, areas: [{ setting: 'indoor' }] },
        row({ area: 'indoor' }),
        [],
      ),
    ).toBe('no-area')
  })

  it('an old booking without an area at a listing with areas counts only against other such bookings', () => {
    const l = listing([{ setting: 'indoor', tables: 5 }], 1)
    expect(areaCapacityVerdict(l, row(), [row({ id: 1, area: 'indoor' })])).toBe('ok')
    expect(areaCapacityVerdict(l, row(), [row({ id: 1 })])).toBe('full')
  })
})

describe('the partner allow-list and the booking request', () => {
  it('lets a partner edit their seating areas', () => {
    expect(PARTNER_EDITABLE_FIELDS).toContain('seatingAreas')
  })

  const request = {
    business: 7,
    start: '2026-12-03T17:00:00.000Z',
    end: '2026-12-03T19:00:00.000Z',
    partySize: 2,
  }

  it('accepts any area key as text, and an empty one not', () => {
    for (const area of SEATING_AREA_KEYS) {
      expect(bookingRequestSchema.safeParse({ ...request, area }).success, area).toBe(true)
      expect(availabilityQuerySchema.safeParse({ ...request, area }).success, area).toBe(true)
    }
    expect(bookingRequestSchema.safeParse(request).success).toBe(true)
    expect(bookingRequestSchema.safeParse({ ...request, area: 'outdoor:abc' }).success).toBe(true)
    expect(bookingRequestSchema.safeParse({ ...request, area: '' }).success).toBe(false)
  })
})

describe('areaCapacityVerdict at a guest house (Task 6 ruling, kept by the trigger)', () => {
  const row = (id: number): CapacityRow => ({
    id,
    area: null,
    status: 'confirmed',
    roomCount: 0,
    start: at(19),
    end: at(21),
  })

  it('is capacity 1 whatever the stored capacity says', () => {
    expect(areaCapacityVerdict({ capacity: 4, areas: [], getaway: true }, row(0), [row(1)])).toBe(
      'full',
    )
    expect(areaCapacityVerdict({ capacity: 4, areas: [] }, row(0), [row(1)])).toBe('ok')
  })
})
