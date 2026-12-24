import { describe, expect, it } from 'vitest'
import { PARTNER_EDITABLE_BOOKING_KEYS, PARTNER_EDITABLE_FIELDS } from '@vardenia/core'
import { Businesses } from '../collections/Businesses'
import { checkAllowedBody } from './field-shape'
import {
  adoptRowIds,
  buildListingPatch,
  emptyDraft,
  splitFieldErrors,
  type ListingDraft,
  type ListingKinds,
} from './partner-listing-edit'
import { toEditable } from './partner-listing-read'

/**
 * A nightlife owner's setup (17 December 2026): table types, packages,
 * extras, house rules, and the event night's kind, start time and closed
 * switch, through the same patch builder as every other kind of listing.
 */

const NIGHT: ListingKinds = {
  hotel: false,
  getaway: false,
  seating: false,
  nightlife: true,
  visit: ['eventNights'],
}
const OTHER: ListingKinds = { hotel: false, getaway: false, seating: true, visit: [] }

const night = (over = {}) => ({
  key: 'n',
  id: 'n1',
  name: 'Oriental Fridays',
  day: 'fri' as const,
  date: '',
  details: '',
  type: 'oriental-night',
  startTime: '22:00',
  closed: false,
  ...over,
})

const draft = (over: Partial<ListingDraft['nightlife']> = {}): ListingDraft => ({
  ...emptyDraft(),
  visit: { ...emptyDraft().visit, eventNights: [night()] },
  nightlife: { ...emptyDraft().nightlife, ...over },
})

const OPTS = { descriptionEditable: false, dir: 'ltr' as const }
const patch = (before: ListingDraft, after: ListingDraft, kinds = NIGHT) =>
  buildListingPatch(before, after, kinds, OPTS)

const pack = (over = {}) => ({
  key: 'p',
  id: null,
  name: 'Open Bar',
  description: '',
  drinks: '',
  price: '45',
  unit: 'per-guest' as const,
  minGuests: '2',
  maxGuests: '',
  nights: [] as string[],
  tableTypes: [] as string[],
  active: true,
  ...over,
})

describe('the nightlife field is on the owner allow-list', () => {
  it('is a partner-editable field', () => {
    expect(PARTNER_EDITABLE_FIELDS).toContain('nightlife')
  })
})

describe('buildListingPatch for nightlife', () => {
  it('sends nothing when nothing changed', () => {
    expect(patch(draft(), draft()).body).toEqual({})
  })

  it('sends the whole group when a package is added', () => {
    const { body, problems } = patch(draft(), draft({ packages: [pack()] }))
    expect(problems).toEqual({})
    expect(body.nightlife).toMatchObject({
      packages: [
        {
          name: 'Open Bar',
          price: 45,
          unit: 'per-guest',
          minGuests: 2,
          maxGuests: null,
          active: true,
        },
      ],
      tableTypes: [],
      extras: [],
    })
  })

  it('keeps the row id so a saved row stays the same row', () => {
    const { body } = patch(draft(), draft({ packages: [pack({ id: 'abc' })] }))
    expect(body.nightlife).toHaveProperty('packages.0.id', 'abc')
  })

  it('maps table types, extras and house rules', () => {
    const { body, problems } = patch(
      draft(),
      draft({
        tableTypes: [
          { key: 't', id: null, name: 'Lounge', note: 'Sofas', minSeats: '2', maxSeats: '4' },
        ],
        extras: [{ key: 'e', id: null, name: 'Cake', price: '10', unit: 'each', active: true }],
        rules: { minAge: '18', dressCode: 'Smart casual', holdMinutes: '15' },
      }),
    )
    expect(problems).toEqual({})
    expect(body.nightlife).toMatchObject({
      tableTypes: [{ name: 'Lounge', note: 'Sofas', minSeats: 2, maxSeats: 4 }],
      extras: [{ name: 'Cake', price: 10, unit: 'each' }],
      rules: { minAge: 18, dressCode: 'Smart casual', holdMinutes: 15 },
    })
  })

  it.each([
    ['a missing name', { packages: [pack({ name: ' ' })] }, 'nightlife.packages.0.name'],
    ['a negative price', { packages: [pack({ price: '-1' })] }, 'nightlife.packages.0.price'],
    [
      'a price that is not a number',
      { packages: [pack({ price: 'abc' })] },
      'nightlife.packages.0.price',
    ],
    ['no price', { packages: [pack({ price: '' })] }, 'nightlife.packages.0.price'],
    [
      'more than the cap',
      { packages: Array.from({ length: 21 }, (_, i) => pack({ key: `p${i}` })) },
      'nightlife.packages',
    ],
    [
      'min seats above max seats',
      { tableTypes: [{ key: 't', id: null, name: 'L', note: '', minSeats: '5', maxSeats: '2' }] },
      'nightlife.tableTypes.0.maxSeats',
    ],
    [
      'min guests above max guests',
      { packages: [pack({ minGuests: '6', maxGuests: '3' })] },
      'nightlife.packages.0.maxGuests',
    ],
    [
      'a bad extra price',
      { extras: [{ key: 'e', id: null, name: 'Cake', price: 'x', unit: 'each', active: true }] },
      'nightlife.extras.0.price',
    ],
  ])('refuses %s and sends nothing', (_label, over, path) => {
    const { body, problems } = patch(draft(), draft(over as never))
    expect(body).toEqual({})
    expect(Object.keys(problems)).toContain(path)
  })

  it("drops a package night that is not one of the listing's event nights", () => {
    const { body } = patch(draft(), draft({ packages: [pack({ nights: ['n1', 'gone'] })] }))
    expect(body.nightlife).toHaveProperty('packages.0.nights', ['n1'])
  })

  it('sends the table types a package is offered on, and drops one that no longer exists', () => {
    const lounge = { key: 't', id: 't1', name: 'Lounge', note: '', minSeats: '', maxSeats: '' }
    const { body } = patch(
      draft(),
      draft({ tableTypes: [lounge], packages: [pack({ tableTypes: ['t1', 'gone'] })] }),
    )
    expect(body.nightlife).toHaveProperty('packages.0.tableTypes', ['t1'])
  })

  it('keeps a package tied to a removed table type tied, instead of putting it on every table', () => {
    const { body } = patch(draft(), draft({ packages: [pack({ tableTypes: ['gone'] })] }))
    expect(body.nightlife).toHaveProperty('packages.0.tableTypes', ['gone'])
  })

  it('keeps a package tied to a removed night tied, instead of putting it on sale every night', () => {
    const { body } = patch(draft(), draft({ packages: [pack({ nights: ['gone'] })] }))
    expect(body.nightlife).toHaveProperty('packages.0.nights', ['gone'])
  })

  it('does not build nightlife for a kind that is not nightlife', () => {
    expect(patch(draft(), draft({ packages: [pack()] }), OTHER).body).not.toHaveProperty(
      'nightlife',
    )
  })
})

describe('the real guard accepts what the form builds', () => {
  it('lets a full nightlife body through the allow-list at every depth', () => {
    const after = draft({
      tableTypes: [
        { key: 't', id: 'x', name: 'Lounge', note: 'Sofas', minSeats: '2', maxSeats: '4' },
      ],
      packages: [pack({ id: 'y', nights: ['n1'] })],
      extras: [{ key: 'e', id: null, name: 'Cake', price: '10', unit: 'each', active: true }],
      rules: { minAge: '18', dressCode: 'Smart', holdMinutes: '15' },
    })
    after.visit.eventNights = [night({ closed: true })]
    const { body } = patch(draft(), after)
    expect(Object.keys(body).sort()).toEqual(['nightlife', 'visit'])
    expect(() => checkAllowedBody(body, Businesses.fields, PARTNER_EDITABLE_FIELDS)).not.toThrow()
  })
})

describe('a nightlife owner booking settings', () => {
  const withBooking = (over: Partial<ListingDraft['booking']>): ListingDraft => ({
    ...draft(),
    booking: { ...draft().booking, ...over },
  })
  it('sends the restaurant-style settings, never menu or enabled', () => {
    const { body, problems } = patch(
      draft(),
      withBooking({
        cancellationNoticeHours: 12,
        leadTimeMinutes: 45,
        minPartySize: 2,
        maxPartySize: 10,
        maxAdvanceDays: 30,
      } as never),
    )
    expect(problems).toEqual({})
    expect(body.booking).toMatchObject({ cancellationNoticeHours: 12, leadTimeMinutes: 45 })
    expect(body.booking).not.toHaveProperty('enabled')
    expect(body).not.toHaveProperty('menu')
    expect(() =>
      checkAllowedBody(body, Businesses.fields, PARTNER_EDITABLE_FIELDS, {
        booking: PARTNER_EDITABLE_BOOKING_KEYS,
      }),
    ).not.toThrow()
  })

  it('places its field errors on the form', () => {
    const { placed } = splitFieldErrors(
      { 'booking.leadTimeMinutes': 'number', 'booking.maxPartySize': 'number' },
      NIGHT,
      false,
    )
    expect(Object.keys(placed)).toHaveLength(2)
  })
})

describe('event nights carry kind, start time and closed', () => {
  it('sends them with the night', () => {
    const before = draft()
    const after = draft()
    after.visit.eventNights = [night({ type: 'one-man-show', startTime: '21:30', closed: true })]
    const { body, problems } = patch(before, after)
    expect(problems).toEqual({})
    expect((body.visit as { eventNights: unknown[] }).eventNights[0]).toMatchObject({
      type: 'one-man-show',
      startTime: '21:30',
      closed: true,
    })
  })

  it('refuses a bad start time', () => {
    const after = draft()
    after.visit.eventNights = [night({ startTime: '9pm' })]
    const { body, problems } = patch(draft(), after)
    expect(body).toEqual({})
    expect(problems['visit.eventNights.0.startTime']).toBeTruthy()
  })

  it('clears an empty kind and an empty time', () => {
    const after = draft()
    after.visit.eventNights = [night({ type: '', startTime: '' })]
    const { body } = patch(draft(), after)
    const row = (body.visit as { eventNights: unknown[] }).eventNights[0]
    expect(row).toMatchObject({ type: null, startTime: null })
  })

  it('says so when a closed night is opened again, as a saved row keeps what is left out', () => {
    const before = draft()
    before.visit.eventNights = [night({ closed: true })]
    const after = draft()
    after.visit.eventNights = [night({ closed: false })]
    const { body } = patch(before, after)
    expect((body.visit as { eventNights: unknown[] }).eventNights[0]).toMatchObject({
      closed: false,
    })
  })
})

describe('reading a nightlife listing into the form', () => {
  const doc = {
    subcategories: ['nightlife'],
    visit: {
      eventNights: [
        {
          id: 'n1',
          name: 'Fridays',
          day: 'fri',
          type: 'live-dj',
          startTime: '22:00',
          closed: true,
        },
      ],
    },
    nightlife: {
      tableTypes: [{ id: 't1', name: 'Lounge', note: 'Sofas', minSeats: 2, maxSeats: 4 }],
      packages: [
        {
          id: 'p1',
          name: 'Open Bar',
          price: 45,
          unit: 'per-guest',
          minGuests: 2,
          nights: ['n1'],
          active: true,
        },
      ],
      extras: [{ id: 'e1', name: 'Cake', price: 10, unit: 'each', active: false }],
      rules: { minAge: 18, dressCode: 'Smart', holdMinutes: 15 },
    },
  }

  it('is a nightlife listing with its rows as text for the inputs', () => {
    const { kinds, initial: d } = toEditable(doc as never)
    expect(kinds.nightlife).toBe(true)
    expect(d.nightlife.tableTypes[0]).toMatchObject({ id: 't1', minSeats: '2', maxSeats: '4' })
    expect(d.nightlife.packages[0]).toMatchObject({
      id: 'p1',
      price: '45',
      nights: ['n1'],
      active: true,
    })
    expect(d.nightlife.extras[0]).toMatchObject({ active: false })
    expect(d.nightlife.rules).toEqual({ minAge: '18', dressCode: 'Smart', holdMinutes: '15' })
    expect(d.visit.eventNights[0]).toMatchObject({
      type: 'live-dj',
      startTime: '22:00',
      closed: true,
    })
  })

  it('is not nightlife for a restaurant', () => {
    const { kinds } = toEditable({ subcategories: ['restaurants'] } as never)
    expect(kinds.nightlife).toBeFalsy()
  })
})

describe('after a save', () => {
  it('adopts the ids Payload gave the new rows, by position', () => {
    const d = draft({ packages: [pack(), pack({ key: 'q', name: 'Two' })] })
    const out = adoptRowIds(d, {
      nightlife: { packages: [{ id: 'a' }, { id: 'b' }], tableTypes: [], extras: [] },
    })
    expect(out.nightlife.packages.map((p) => p.id)).toEqual(['a', 'b'])
  })
})

describe('errors shown beside the inputs', () => {
  it('places nightlife field errors on the form for a nightlife listing', () => {
    const { placed, unplaced } = splitFieldErrors(
      { 'nightlife.packages.0.price': 'number', 'nightlife.rules.minAge': 'number' },
      NIGHT,
      false,
    )
    expect(Object.keys(placed)).toHaveLength(2)
    expect(unplaced).toEqual([])
  })
})

/** The kitchen's and the bar's closing times (22 December 2026): guests' information only. */
describe('kitchen and bar closing times', () => {
  const doc = {
    subcategories: ['restaurants'],
    visit: { kitchenClosesAt: '22:30', barClosesAt: '01:30' },
  }

  it('reads them, sends a changed one and clears an emptied one', () => {
    const { kinds, initial } = toEditable(doc as never)
    expect(kinds.visit).toEqual(['kitchenClosesAt', 'barClosesAt'])
    expect(initial.visit).toMatchObject({ kitchenClosesAt: '22:30', barClosesAt: '01:30' })
    const next = {
      ...initial,
      visit: { ...initial.visit, kitchenClosesAt: '23:00', barClosesAt: '' },
    }
    const { body, problems } = buildListingPatch(initial, next, kinds, {
      descriptionEditable: false,
      dir: 'ltr',
    })
    expect(problems).toEqual({})
    expect(body).toEqual({ visit: { kitchenClosesAt: '23:00', barClosesAt: null } })
  })

  it('refuses a time that is not 24-hour HH:MM, beside its box', () => {
    const { kinds, initial } = toEditable(doc as never)
    const next = { ...initial, visit: { ...initial.visit, barClosesAt: '1 am' } }
    const { problems } = buildListingPatch(initial, next, kinds, {
      descriptionEditable: false,
      dir: 'ltr',
    })
    expect(problems).toEqual({ 'visit.barClosesAt': 'time' })
  })
})

describe('the smoking section', () => {
  it('reads as off until ticked, and sends both ticking and unticking', () => {
    const read = (smokingSection?: boolean) =>
      toEditable({ subcategories: ['nightlife'], nightlife: { smokingSection } } as never).initial
        .nightlife.smokingSection
    expect([read(), read(false), read(true)]).toEqual([false, false, true])
    const off = draft()
    const on = draft({ smokingSection: true })
    expect(patch(off, on).body.nightlife).toMatchObject({ smokingSection: true })
    expect(patch(on, off).body.nightlife).toMatchObject({ smokingSection: false })
  })
})
