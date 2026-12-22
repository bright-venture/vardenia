import { describe, expect, it } from 'vitest'
import { Businesses } from './Businesses'

/**
 * The sidebar's three magazine fields (22 December 2026) belong to the listing
 * itself, which the older one-place form filled. A listing made through the
 * Magazine Places form keeps each place's issue, number and layout in its
 * magazine places instead, so these three would sit empty and look like
 * missing data. They are hidden there while empty; a listing made by staff, or
 * one that already holds a value, keeps them.
 */

type Cond = (data: object, sibling: object) => boolean
type Loose = { name?: string; admin?: { condition?: Cond } }
const field = (name: string) =>
  (Businesses.fields as unknown as Loose[]).find((f) => f.name === name)!
const shown = (name: string, data: object = {}) => field(name).admin?.condition?.(data, {}) ?? true

const FIELDS = ['issue', 'listingNumber', 'pageLayout']
const VALUE: Record<string, unknown> = { issue: 18, listingNumber: 310, pageLayout: 'three-third' }
const fromForm = { submission: { reference: 'VD-36' } }
const withPlaces = { magazinePlaces: { docs: [{ id: 9 }] } }

describe('sidebar magazine fields', () => {
  it.each(FIELDS)('shows %s on a listing staff made (no form, no places)', (name) => {
    expect(shown(name, {})).toBe(true)
  })

  it.each(FIELDS)('hides an empty %s on a listing made through the form', (name) => {
    expect(shown(name, fromForm)).toBe(false)
  })

  it.each(FIELDS)('hides an empty %s on a listing that has magazine places', (name) => {
    expect(shown(name, withPlaces)).toBe(false)
  })

  it.each(FIELDS)('keeps %s visible when it holds a value, whatever its origin', (name) => {
    expect(shown(name, { ...fromForm, ...withPlaces, [name]: VALUE[name] })).toBe(true)
  })

  it('still hides the listing number on a sample listing', () => {
    expect(shown('listingNumber', { isSample: true })).toBe(false)
  })
})
