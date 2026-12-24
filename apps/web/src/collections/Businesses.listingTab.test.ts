import { describe, expect, it } from 'vitest'
import { Businesses } from './Businesses'

/**
 * The admin Listing tab shows each kind of place only the fields it uses (the
 * same rules as the partner's Listing details form: core amenitiesFor,
 * guestPricesFor, canBeFreeEntry, visitFieldsFor). A field that already holds
 * a value stays visible, so nothing saved is ever hidden from staff.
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
    ...(f.tabs ? f.tabs.flatMap((tab) => all(tab.fields)) : []),
  ])
const top = Businesses.fields as unknown as Loose[]
const named = (name: string, parent: Loose[] = top) => all(parent).find((f) => f.name === name)!

/** Whether the admin shows `field` for a listing of this kind (`visit` = its saved visit details). */
const shown = (field: Loose, kind: string, data: object = {}, sibling: object = {}) =>
  field.admin?.condition ? field.admin.condition({ subcategories: [kind], ...data }, sibling) : true

const visit = named('visit')
/** The visit group's own fields, looking into rows but not into arrays (a festival edition has its own line-up). */
const ownField = (fields: Loose[], name: string): Loose | undefined =>
  fields.find((f) => f.name === name) ??
  fields
    .filter((f) => !f.name)
    .map((f) => ownField(f.fields ?? [], name))
    .find(Boolean)
const visitShown = (name: string, kind: string, saved: object = {}) =>
  shown(ownField(visit.fields ?? [], name)!, kind, { visit: saved }, saved)

describe('Listing tab, field by field', () => {
  it('shows the menu to restaurants only', () => {
    const menu = named('menu')
    expect(shown(menu, 'restaurants')).toBe(true)
    for (const kind of ['hotels', 'nightlife', 'pools', 'festivals']) {
      expect(shown(menu, kind)).toBe(false)
    }
  })

  it('shows guest prices to the kinds that state them', () => {
    const prices = named('guestPrices')
    for (const kind of [
      'pools',
      'nightlife',
      'historic-sites',
      'guided-tours',
      'festivals',
      'gyms',
    ]) {
      expect(shown(prices, kind)).toBe(true)
    }
    for (const kind of ['restaurants', 'hotels', 'getaways', 'activities']) {
      expect(shown(prices, kind)).toBe(false)
    }
  })

  it('shows Free entry to historic sites and festivals only', () => {
    const free = named('freeEntry')
    expect(shown(free, 'historic-sites')).toBe(true)
    expect(shown(free, 'festivals')).toBe(true)
    for (const kind of ['restaurants', 'nightlife', 'pools', 'hotels']) {
      expect(shown(free, kind)).toBe(false)
    }
  })

  it('shows Payment accepted only where a booking can be taken', () => {
    const payments = named('payments')
    expect(shown(payments, 'restaurants')).toBe(true)
    expect(shown(payments, 'pools')).toBe(false)
    expect(shown(payments, 'pools', { payments: { cash: true } })).toBe(true)
  })

  it('shows the Visit details group only to the kinds that have visit details', () => {
    for (const kind of [
      'festivals',
      'guided-tours',
      'activities',
      'pools',
      'historic-sites',
      'nightlife',
      'restaurants',
      'services',
    ]) {
      expect(shown(visit, kind)).toBe(true)
    }
    for (const kind of ['cafes', 'hotels', 'getaways', 'gyms']) {
      expect(shown(visit, kind)).toBe(false)
    }
  })

  it('keeps a field visible when it already holds a value', () => {
    expect(shown(named('menu'), 'hotels', { menu: 12 })).toBe(true)
    expect(
      shown(named('guestPrices'), 'restaurants', { guestPrices: [{ kind: 'entry', price: 5 }] }),
    ).toBe(true)
    expect(shown(named('freeEntry'), 'restaurants', { freeEntry: true })).toBe(true)
    expect(shown(visit, 'restaurants', { visit: { lineup: 'DJ' } })).toBe(true)
  })

  it.each([
    ['festivalDates', 'festivals', ['restaurants', 'guided-tours', 'nightlife']],
    ['lineup', 'festivals', ['restaurants', 'guided-tours']],
    ['ticketUrl', 'festivals', ['restaurants', 'nightlife']],
    ['meetingPoint', 'guided-tours', ['restaurants', 'festivals', 'activities']],
    ['departures', 'guided-tours', ['festivals', 'activities']],
    ['durationHours', 'guided-tours', ['festivals', 'activities']],
    ['maxGroupSize', 'guided-tours', ['festivals', 'activities']],
    ['languages', 'guided-tours', ['festivals', 'services']],
    ['included', 'guided-tours', ['festivals', 'activities']],
    ['eventNights', 'nightlife', ['restaurants', 'festivals']],
    ['kitchenClosesAt', 'restaurants', ['cafes', 'hotels', 'pools']],
    ['barClosesAt', 'nightlife', ['cafes', 'hotels', 'pools']],
    ['serviceType', 'services', ['restaurants', 'guided-tours']],
    ['activityTypes', 'activities', ['guided-tours', 'pools']],
    ['activityOffers', 'activities', ['guided-tours', 'pools']],
    ['seasonFrom', 'pools', ['restaurants', 'festivals']],
    ['seasonTo', 'historic-sites', ['restaurants', 'guided-tours']],
  ])('shows %s to %s only', (name, kind, others) => {
    expect(visitShown(name, kind)).toBe(true)
    for (const other of others) expect(visitShown(name, other)).toBe(false)
  })

  it('keeps a saved visit detail visible on a kind that does not use it', () => {
    expect(visitShown('lineup', 'restaurants', { lineup: 'DJ' })).toBe(true)
    expect(visitShown('meetingPoint', 'restaurants', { meetingPoint: 'Gate' })).toBe(true)
  })

  it('has no price range any more', () => {
    expect(all(top).find((f) => f.name === 'priceRange')).toBeUndefined()
  })

  it('has no listing-wide minimum age any more', () => {
    expect(ownField(visit.fields ?? [], 'minAge')).toBeUndefined()
  })
})
