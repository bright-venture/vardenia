import { describe, expect, it } from 'vitest'
import { nightlifeViewOf, venueDetailsOf } from './nightlife-view'

/**
 * What a venue sees on a nightlife request (17 December 2026): the night, the
 * table, the package and extras with their prices, the occasion. A booking of
 * any other kind has none of it, so the venue's list reads as before.
 */

const row = (over: Record<string, unknown> = {}) => ({
  nightlife: {
    eventName: 'Oriental Fridays',
    eventType: 'oriental-night',
    tableTypeId: 'lounge',
    tableTypeName: 'Lounge seating',
    smoking: true,
    occasion: 'Birthday',
    packageId: 'open',
    extraId: 'cake',
  },
  price: {
    total: 100,
    lines: [
      { label: 'Open Bar × 2', amount: 90 },
      { label: 'Birthday cake', amount: 10 },
    ],
  },
  ...over,
})

describe('nightlifeViewOf', () => {
  it('reads the night, table, occasion and priced lines', () => {
    expect(nightlifeViewOf(row())).toEqual({
      event: { name: 'Oriental Fridays', type: 'oriental-night' },
      tableName: 'Lounge seating',
      smoking: true,
      occasion: 'Birthday',
      lines: [
        { label: 'Open Bar × 2', amount: 90 },
        { label: 'Birthday cake', amount: 10 },
      ],
      total: 100,
    })
  })

  it('is null for a booking with no nightlife content', () => {
    expect(nightlifeViewOf({})).toBeNull()
    expect(nightlifeViewOf({ nightlife: {} })).toBeNull()
    expect(nightlifeViewOf({ nightlife: { smoking: false } })).toBeNull()
    expect(nightlifeViewOf({ nightlife: null, price: { total: 5, lines: [] } })).toBeNull()
  })

  it('shows a table-only request with no lines and no total', () => {
    const view = nightlifeViewOf({ nightlife: { tableTypeName: 'Bar seating' } })
    expect(view).toMatchObject({ tableName: 'Bar seating', lines: [], total: null, event: null })
  })

  it('ignores malformed lines instead of throwing', () => {
    const view = nightlifeViewOf(
      row({ price: { total: 'x', lines: [null, { label: 'Ok', amount: 5 }, { label: 3 }] } }),
    )
    expect(view?.lines).toEqual([{ label: 'Ok', amount: 5 }])
    expect(view?.total).toBeNull()
  })

  it('leaves smoking out unless it was asked for', () => {
    expect(
      nightlifeViewOf(row({ nightlife: { tableTypeName: 'Lounge', smoking: false } }))?.smoking,
    ).toBe(false)
  })
})

describe('venueDetailsOf', () => {
  it('turns the view into email rows in reading order', () => {
    expect(venueDetailsOf(nightlifeViewOf(row())!)).toEqual([
      ['Night', 'Oriental Fridays'],
      ['Table', 'Lounge seating (smoking)'],
      ['Open Bar × 2', '$90'],
      ['Birthday cake', '$10'],
      ['Occasion', 'Birthday'],
    ])
  })
})
