import { describe, expect, it } from 'vitest'
import { branchGroups, branchName, nameFormMainPlace, splitFormBranches } from './splitFormBranches'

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
  const req = (rows: unknown[], others: number, brand = 'Burger King') =>
    ({
      payload: {
        find: async () => ({ docs: rows }),
        findByID: async () => ({ name: brand }),
        count: async () => ({ totalDocs: others }),
      },
    }) as never
  const run = (
    name: string,
    rows: unknown[] = places,
    others = 0,
    doc: Record<string, unknown> = {},
  ) =>
    nameFormMainPlace({
      data: { _status: 'published', brand: 9 },
      originalDoc: {
        id: 1,
        _status: 'draft',
        name,
        submission: { plan: 'magazine', ownerEmail: 'o@example.com' },
        ...doc,
      },
      req: req(rows, others),
    } as never) as Promise<Record<string, unknown>>

  it('names the business brand plus town when the form made other branches', async () => {
    expect((await run('Burger King')).name).toBe('Burger King Beirut')
  })
  it('keeps a name the owner chose, and a form with no other branch', async () => {
    expect((await run('Burger King Hamra')).name).toBeUndefined()
    expect((await run('Burger King', [places[0]])).name).toBeUndefined()
  })
  it('adds the town to a one-place form that joins a brand with other listings', async () => {
    const one = [{ position: 1, governorate: 'chouf', city: 'deir-el-qamar', newBranch: false }]
    expect((await run('Burger King', one, 2)).name).toMatch(/^Burger King Deir [Ee]l Qamar$/)
    expect((await run('Burger King Chouf', one, 2)).name).toBeUndefined()
  })
  it('uses the town of a website-only listing, and leaves a published one alone', async () => {
    const website = { submission: { plan: 'website' }, town: 'Batroun' }
    expect((await run('Burger King', [], 1, website)).name).toBe('Burger King Batroun')
    const live = { ...website, _status: 'published' }
    expect((await run('Burger King', [], 1, live)).name).toBeUndefined()
  })
})

describe('splitFormBranches', () => {
  // 11 December 2026: a branch's QR link-back (context skipQrGeneration) merged
  // into the shared req.context, and the business itself then got no code.
  it("leaves the save's context as it found it, so the business still gets its QR code", async () => {
    const context: Record<string, unknown> = { kept: 1 }
    const req = {
      context,
      payload: {
        find: async (args: { collection: string }) =>
          args.collection === 'magazine-places'
            ? {
                docs: [
                  { id: 1, position: 1, governorate: 'beirut', newBranch: false },
                  { id: 2, position: 2, governorate: 'matn', newBranch: true },
                ],
              }
            : { docs: [] },
        findByID: async () => ({ id: 1, name: 'Cedar Grill', category: 'food' }),
        create: async () => ({ id: 2 }),
        // What Payload does with a nested save's context, and what the branch's
        // own ensureQrCode adds when it links its code back.
        update: async (args: { context?: Record<string, unknown> }) => {
          Object.assign(context, args.context ?? {}, { skipQrGeneration: true })
          return {}
        },
      },
    }
    await splitFormBranches({
      doc: {
        id: 1,
        _status: 'published',
        brand: 9,
        submission: { plan: 'magazine', ownerEmail: 'o@example.com' },
      },
      previousDoc: { _status: 'draft' },
      req,
    } as never)
    expect(context).toEqual({ kept: 1 })
  })
})
