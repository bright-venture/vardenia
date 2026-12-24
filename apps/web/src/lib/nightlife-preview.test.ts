import { describe, expect, it } from 'vitest'
import { emptyDraft, type EventNightRow, type NightPackageRow } from './partner-listing-edit'
import { nightlifePreview } from './nightlife-preview'

const FRIDAY = '2026-12-25'
const SATURDAY = '2026-12-26'

const night = (over: Partial<EventNightRow> = {}): EventNightRow => ({
  key: 'n',
  id: 'fri',
  name: 'Oriental Fridays',
  day: 'fri',
  date: '',
  details: '',
  closed: false,
  ...over,
})
const pack = (over: Partial<NightPackageRow>): NightPackageRow => ({
  key: 'p',
  id: 'p1',
  name: 'Open Bar',
  description: '',
  drinks: '',
  price: '45',
  unit: 'per-guest',
  minGuests: '',
  maxGuests: '',
  nights: [],
  tableTypes: [],
  active: true,
  ...over,
})
const setup = (...packages: NightPackageRow[]) => {
  const draft = emptyDraft().nightlife
  draft.tableTypes = [
    { key: 't1', id: 'bar', name: 'Bar', note: '', minSeats: '1', maxSeats: '4' },
    { key: 't2', id: null, name: 'VIP', note: '', minSeats: '', maxSeats: '' },
  ]
  draft.packages = packages
  draft.extras = [
    { key: 'e', id: 'e1', name: 'Cake', price: '25', unit: 'each', active: true },
    { key: 'e2', id: 'e2', name: 'Old', price: '5', unit: 'each', active: false },
  ]
  return draft
}
const problem = (
  row: Partial<NightPackageRow>,
  choice: { night?: string; guests?: number; table?: string } = {},
  nights = [night()],
) =>
  nightlifePreview(setup(pack(row)), nights, [], { night: FRIDAY, guests: 2, ...choice })
    .packages[0]?.problem

describe('checking what guests see', () => {
  it('adds up the package per guest and the extra, and leaves out an extra not offered', () => {
    const result = nightlifePreview(setup(pack({})), [night()], [], {
      night: FRIDAY,
      guests: 3,
      package: 'p1',
      extra: 'e1',
    })
    expect(result.lines.map((line) => line.amount)).toEqual([135, 25])
    expect(result.total).toBe(160)
    expect(result.event).toBe('Oriental Fridays')
    expect(result.extras.map((row) => row.name)).toEqual(['Cake'])
  })

  it('says why a package is not offered', () => {
    expect(problem({ nights: ['fri'] })).toBeNull()
    expect(problem({ nights: ['fri'] }, { night: SATURDAY })).toEqual({
      kind: 'nights',
      names: ['Oriental Fridays'],
    })
    expect(problem({ tableTypes: ['bar'] }, { table: 't2' })).toEqual({
      kind: 'tables',
      names: ['Bar'],
    })
    expect(problem({ minGuests: '6' }, { table: 't2' })).toEqual({ kind: 'min', count: 6 })
    expect(problem({ maxGuests: '2' }, { guests: 3 })).toEqual({ kind: 'max', count: 2 })
    expect(problem({ active: false })).toEqual({ kind: 'off' })
    expect(problem({ price: '' })).toEqual({ kind: 'incomplete' })
    expect(problem({ nights: ['deleted'] })).toEqual({ kind: 'gone' })
  })

  it('does not price a package that is not offered', () => {
    const result = nightlifePreview(setup(pack({ nights: ['fri'] })), [night()], [], {
      night: SATURDAY,
      guests: 2,
      package: 'p1',
    })
    expect(result.total).toBe(0)
    expect(result.lines).toEqual([])
  })

  it('says when nobody can book: a closed night, a closed day, too many for the table', () => {
    const draft = setup(pack({}))
    const hours = [
      { day: 'fri', opens: '21:00', closes: '03:00' },
      { day: 'sat', closed: true },
    ] as never
    const blocked = (on: string, guests = 2, nights = [night()]) =>
      nightlifePreview(draft, nights, hours, { night: on, guests }).blocked
    expect(blocked(FRIDAY)).toBeNull()
    expect(blocked(SATURDAY)).toBe('day-closed')
    expect(blocked('2026-12-27')).toBe('day-closed')
    expect(blocked(FRIDAY, 2, [night({ closed: true })])).toBe('night-closed')
    expect(blocked(FRIDAY, 5)).toBe('seats')
  })
})
