import { describe, expect, it } from 'vitest'
import type { Field, FieldAccess } from 'payload'
import { Bookings, bookingPriceRead } from './Bookings'

/**
 * What a nightlife booking remembers (17 December 2026): the event night, the
 * table type, the package and extra chosen, the occasion and that the guest
 * accepted the house rules. Written once by the booking service; read by
 * staff, the venue and the guest; never written through the API.
 */

const staff = { id: 1, collection: 'users', roles: ['staff'] }
const owner = { id: 7, collection: 'business-users', businesses: [10] }
const otherOwner = { id: 8, collection: 'business-users', businesses: [12] }
const customer = { id: 30, collection: 'customers' }
const doc = { id: 99, business: 10, customer: 30 }

const group = Bookings.fields.find((f) => 'name' in f && f.name === 'nightlife') as
  Extract<Field, { type: 'group' }> | undefined

const names = (group?.fields ?? []).flatMap((f) => ('name' in f ? [f.name] : []))
const args = (user: unknown) => ({ req: { user }, doc }) as unknown as Parameters<FieldAccess>[0]

describe('the nightlife group on bookings', () => {
  it('holds the event, table, package, extra, occasion and rules acceptance', () => {
    expect(group?.type).toBe('group')
    expect(names).toEqual([
      'eventName',
      'eventType',
      'tableTypeId',
      'tableTypeName',
      'smoking',
      'occasion',
      'packageId',
      'extraId',
      'rulesAcceptedAt',
    ])
  })

  it('is never created through the API, and only staff can correct it afterwards', () => {
    for (const user of [staff, owner, customer, null]) {
      expect(group?.access?.create?.(args(user))).toBe(false)
    }
    expect(group?.access?.update?.(args(staff))).toBe(true)
    for (const user of [owner, otherOwner, customer, null]) {
      expect(group?.access?.update?.(args(user))).toBe(false)
    }
    expect(group?.admin?.readOnly).not.toBe(true)
  })

  it('is read like the price: staff, its venue and its guest only', () => {
    const readAccess = group?.access?.read
    expect(readAccess).toBe(bookingPriceRead)
    expect(bookingPriceRead(args(owner))).toBe(true)
    expect(bookingPriceRead(args(otherOwner))).toBe(false)
  })

  it('limits the occasion to 80 characters', () => {
    const occasion = group?.fields.find((f) => 'name' in f && f.name === 'occasion') as
      { maxLength?: number } | undefined
    expect(occasion?.maxLength).toBe(80)
  })
})
