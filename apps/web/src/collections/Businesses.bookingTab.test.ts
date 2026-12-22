import { describe, expect, it } from 'vitest'
import { Businesses } from './Businesses'

/**
 * The admin Bookings tab shows each kind of place only the rules its booking
 * actually reads (22 December 2026):
 *
 * - a restaurant and a nightlife venue have no capacity and no duration limits
 *   (the end is the listing's rule: how long a table is held);
 * - a hotel and a guest house are counted in nights and guests, so the party
 *   size rules are not read; a guest house is one stay at a time, so no
 *   capacity there either (a hotel keeps it for the case of no room types);
 * - every other bookable kind uses all of them.
 */

type Cond = (data: object, sibling: object) => boolean
type Loose = {
  name?: string
  fields?: Loose[]
  tabs?: { fields: Loose[] }[]
  admin?: { condition?: Cond }
}

const all = (fields: Loose[]): Loose[] =>
  fields.flatMap((f) => [
    f,
    ...(f.fields ? all(f.fields) : []),
    ...(f.tabs ? f.tabs.flatMap((t) => all(t.fields)) : []),
  ])
const booking = (Businesses.fields as unknown as Loose[])
  .flatMap((f) => all([f]))
  .find((f) => f.name === 'booking')!
const field = (name: string) => all(booking.fields ?? []).find((f) => f.name === name)!

const shown = (name: string, kind: string, enabled = true) =>
  field(name).admin?.condition?.({ subcategories: [kind] }, { enabled }) ?? true

/** Whether the admin shows a field: its own condition and every layout row or group around it. */
const visible = (name: string, kind: string): boolean => {
  const walk = (fields: Loose[], conds: Cond[]): boolean | null => {
    for (const f of fields) {
      const next = f.admin?.condition ? [...conds, f.admin.condition] : conds
      if (f.name === name) return next.every((c) => c({ subcategories: [kind] }, { enabled: true }))
      const inner = f.fields ? walk(f.fields, next) : null
      if (inner !== null) return inner
    }
    return null
  }
  return walk(booking.fields ?? [], []) ?? false
}

const KINDS = ['restaurants', 'nightlife', 'hotels', 'getaways', 'guided-tours', 'activities']

describe('Bookings tab, rule by rule', () => {
  it('lets staff set the table duration and the cancellation notice on nightlife like on a restaurant', () => {
    for (const kind of KINDS) {
      expect(visible('durationMode', kind), `durationMode / ${kind}`).toBe(
        kind === 'restaurants' || kind === 'nightlife',
      )
      expect(visible('cancellationNoticeHours', kind), `notice / ${kind}`).toBe(
        ['restaurants', 'nightlife', 'hotels', 'getaways'].includes(kind),
      )
    }
  })

  it('has no free-text cancellation policy any more', () => {
    expect(all(booking.fields ?? []).find((f) => f.name === 'cancellationPolicy')).toBeUndefined()
  })

  it.each([
    ['capacity', ['hotels']],
    ['minPartySize', ['restaurants', 'nightlife', 'guided-tours', 'activities']],
    ['maxPartySize', ['restaurants', 'nightlife', 'guided-tours', 'activities']],
    ['minDurationMinutes', ['hotels']],
    ['maxDurationMinutes', ['hotels', 'getaways']],
    ['leadTimeMinutes', KINDS],
    ['maxAdvanceDays', KINDS],
  ])('shows %s to %j only', (name, kinds) => {
    for (const kind of KINDS)
      expect(shown(name, kind), `${name} / ${kind}`).toBe(kinds.includes(kind))
  })

  it('shows nothing of the rules while booking is off', () => {
    for (const name of ['capacity', 'minPartySize', 'minDurationMinutes', 'leadTimeMinutes']) {
      expect(shown(name, 'guided-tours', false)).toBe(false)
    }
  })
})
