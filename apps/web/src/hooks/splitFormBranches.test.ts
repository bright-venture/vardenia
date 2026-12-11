import { describe, expect, it } from 'vitest'
import { branchGroups, branchName, nameFormMainPlace } from './splitFormBranches'

const place = (
  position: number,
  extra: Partial<Parameters<typeof branchGroups>[0][number]> = {},
) => ({
  id: position * 10,
  position,
  governorate: 'beirut',
  city: null,
  newBranch: false,
  samePlaceAs: null,
  address: null,
  ...extra,
})

describe('branchGroups', () => {
  it('keeps a form with one place, or no branch marks, on the business', () => {
    expect(branchGroups([place(1)])).toEqual([])
    expect(branchGroups([place(1), place(2)])).toEqual([])
  })

  it('makes one branch per place marked as another branch', () => {
    const groups = branchGroups([
      place(1),
      place(2, { newBranch: true, governorate: 'matn', address: 'Jdeideh' }),
    ])
    expect(groups).toEqual([
      { positions: [2], governorate: 'matn', city: null, address: 'Jdeideh' },
    ])
  })

  it('follows "same place as" to the business or to an earlier branch', () => {
    const groups = branchGroups([
      place(1),
      place(2, { newBranch: true, governorate: 'matn' }),
      place(3, { samePlaceAs: 2 }),
      place(4, { samePlaceAs: 1 }),
    ])
    expect(groups.map((g) => g.positions)).toEqual([[2, 3]])
  })

  it('never makes a branch of the first place', () => {
    expect(branchGroups([place(1, { newBranch: true })])).toEqual([])
  })
})

describe('branchName', () => {
  it('adds the town to the brand', () => {
    expect(branchName('Burger King', { governorate: 'matn', city: null })).toBe('Burger King Matn')
  })
})

describe('nameFormMainPlace', () => {
  const places = [
    { position: 1, governorate: 'beirut', city: null, newBranch: false },
    { position: 2, governorate: 'matn', city: null, newBranch: true },
  ]
  const req = (rows: unknown[], brand = 'Burger King') =>
    ({
      payload: {
        find: async () => ({ docs: rows }),
        findByID: async () => ({ name: brand }),
      },
    }) as never
  const run = (name: string, rows: unknown[] = places) =>
    nameFormMainPlace({
      data: { _status: 'published', brand: 9 },
      originalDoc: {
        id: 1,
        _status: 'draft',
        name,
        submission: { plan: 'magazine', ownerEmail: 'o@example.com' },
      },
      req: req(rows),
    } as never) as Promise<Record<string, unknown>>

  it('names the business brand plus town when the form made other branches', async () => {
    expect((await run('Burger King')).name).toBe('Burger King Beirut')
  })
  it('keeps a name the owner chose, and a form with no other branch', async () => {
    expect((await run('Burger King Hamra')).name).toBeUndefined()
    expect((await run('Burger King', [places[0]])).name).toBeUndefined()
  })
})
