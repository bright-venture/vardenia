import { describe, expect, it } from 'vitest'
import type { Field, FieldAccess } from 'payload'
import { Bookings } from './Bookings'

/** Decline with a message and today's availability (Task 5, 4 December 2026). */

const staff = { id: 1, collection: 'users', roles: ['staff'] }
const owner = { id: 7, collection: 'business-users', businesses: [10] }
const customer = { id: 30, collection: 'customers' }

const field = (name: string) =>
  Bookings.fields.find((f) => 'name' in f && f.name === name) as
    Extract<Field, { type: 'text' }> | undefined

const may = (name: string, user: unknown) =>
  field(name)?.access?.update?.({ req: { user } } as unknown as Parameters<FieldAccess>[0])

describe('declineReason and availabilityToday', () => {
  it('allows a reason of 500 characters', () => {
    expect(field('declineReason')?.maxLength).toBe(500)
  })

  it('has availabilityToday: text, 300 characters, no enumName', () => {
    const f = field('availabilityToday')
    expect(f?.type).toBe('text')
    expect(f?.maxLength).toBe(300)
    expect(f).not.toHaveProperty('enumName')
  })

  it('lets staff and the venue write it, and refuses a customer', () => {
    expect(may('availabilityToday', staff)).toBe(true)
    expect(may('availabilityToday', owner)).toBe(true)
    expect(may('availabilityToday', customer)).toBe(false)
    expect(may('availabilityToday', null)).toBe(false)
    expect(may('declineReason', customer)).toBe(false)
  })
})

describe('durationMode (Task 8, 4 December 2026)', () => {
  const f = () =>
    Bookings.fields.find((x) => 'name' in x && x.name === 'durationMode') as
      Extract<Field, { type: 'select' }> | undefined
  const mayCreate = (user: unknown) =>
    f()?.access?.create?.({ req: { user } } as unknown as Parameters<FieldAccess>[0])

  it("is a select of '2h' and 'open' with no enumName, matching enum_bookings_duration_mode", () => {
    expect(f()?.type).toBe('select')
    expect((f()?.options as { value: string }[]).map((o) => o.value)).toEqual(['2h', 'open'])
    expect(f()).not.toHaveProperty('enumName')
  })

  it('is written by the server only: guests and venues cannot set it', () => {
    for (const user of [customer, owner, null]) {
      expect(may('durationMode', user)).toBe(false)
      expect(mayCreate(user)).toBe(false)
    }
  })
})
