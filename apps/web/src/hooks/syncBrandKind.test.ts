import { describe, expect, it, vi } from 'vitest'
import { syncBrandKind } from './syncBrandKind'

const reqWith = (stored: { kind?: string } | undefined) => {
  const update = vi.fn(async () => ({}))
  const find = vi.fn(async () => ({ docs: stored ? [stored] : [] }))
  return { req: { payload: { find, update } } as never, update, find }
}

describe('syncBrandKind', () => {
  it('sets the brand kind from a new listing of the brand', async () => {
    const { req, update } = reqWith({})
    await syncBrandKind({ doc: { brand: 15, category: 'hospitality' }, operation: 'create', req })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'brands', id: 15, data: { kind: 'hospitality' } }),
    )
  })

  it('leaves a brand whose kind is already right', async () => {
    const { req, update } = reqWith({ kind: 'hospitality' })
    await syncBrandKind({ doc: { brand: 15, category: 'hospitality' }, operation: 'create', req })
    expect(update).not.toHaveBeenCalled()
  })

  it('looks at nothing when the brand and category did not change', async () => {
    const { req, find, update } = reqWith({})
    await syncBrandKind({
      doc: { brand: 15, category: 'hospitality' },
      previousDoc: { brand: 15, category: 'hospitality' },
      operation: 'update',
      req,
    })
    expect(find).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })

  it('follows a listing moved to another brand', async () => {
    const { req, update } = reqWith({ kind: 'food-and-beverage' })
    await syncBrandKind({
      doc: { brand: { id: 20 }, category: 'hospitality' },
      previousDoc: { brand: 15, category: 'hospitality' },
      operation: 'update',
      req,
    })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ id: 20, data: { kind: 'hospitality' } }),
    )
  })

  it('does nothing for a listing with no brand or no category', async () => {
    const { req, find } = reqWith({})
    await syncBrandKind({ doc: { category: 'hospitality' }, operation: 'create', req })
    await syncBrandKind({ doc: { brand: 15 }, operation: 'create', req })
    expect(find).not.toHaveBeenCalled()
  })

  it('does not fail when the brand is gone', async () => {
    const { req, update } = reqWith(undefined)
    await expect(
      syncBrandKind({ doc: { brand: 99, category: 'hospitality' }, operation: 'create', req }),
    ).resolves.toBeTruthy()
    expect(update).not.toHaveBeenCalled()
  })
})
