import { describe, expect, it } from 'vitest'
import { Businesses } from './Businesses'

/**
 * The staff-only Submission group (22 December 2026) is the biggest block on
 * the edit page, and it only means something for a listing that came through a
 * form: one with a reference or a form status, a branch, or one paid on
 * another form. A listing staff made or imported never shows it.
 */

type Cond = (data: object, sibling: object, ctx: { user: object | null }) => boolean
type Loose = { name?: string; admin?: { condition?: Cond } }
const group = (Businesses.fields as unknown as Loose[]).find((f) => f.name === 'submission')!
const staff = { user: { roles: ['staff'] } }
const shown = (data: object, ctx: { user: object | null } = staff) =>
  group.admin!.condition!(data, {}, ctx)

describe('Submission group', () => {
  it('is hidden on a listing staff made or imported', () => {
    expect(shown({})).toBe(false)
    expect(shown({ submission: {} })).toBe(false)
    expect(shown({ submission: { status: null, reference: '' } })).toBe(false)
  })

  it.each([
    ['a reference', { submission: { reference: 'VD-36' } }],
    ['a form status', { submission: { status: 'pending' } }],
    ['a branch', { branchOf: 5 }],
    ['a listing paid on another form', { paidWith: 7 }],
  ])('shows for a listing with %s', (_, data) => {
    expect(shown(data)).toBe(true)
  })

  it('stays hidden from anyone who is not staff, whatever the listing holds', () => {
    expect(shown({ submission: { reference: 'VD-36' } }, { user: null })).toBe(false)
    expect(shown({ submission: { reference: 'VD-36' } }, { user: { roles: ['business'] } })).toBe(
      false,
    )
  })
})
