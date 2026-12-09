import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LOCALES } from '@vardenia/i18n'
import { Closures } from '../collections/Closures'
import { revalidateClosuresAfterChange, revalidateClosuresAfterDelete } from './revalidateClosures'

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath, revalidateTag: vi.fn() }))

const findByID = vi.fn()
const req = { payload: { findByID } } as never
const paths = () => revalidatePath.mock.calls.map(([p]) => p)

beforeEach(() => {
  revalidatePath.mockReset()
  findByID.mockReset().mockResolvedValue({ slug: 'watar' })
})

const expected = ['/directory/watar', ...LOCALES.map((l) => `/${l}/directory/watar`)]

describe('closure cache invalidation', () => {
  it('is registered on the closures collection', () => {
    expect(Closures.hooks?.afterChange ?? []).toContain(revalidateClosuresAfterChange)
    expect(Closures.hooks?.afterDelete ?? []).toContain(revalidateClosuresAfterDelete)
  })

  it('rebuilds the listing page on create and update', async () => {
    const doc = { id: 1, business: 7, startsOn: '2026-08-14', endsOn: '2026-08-16' }
    await revalidateClosuresAfterChange({
      doc,
      previousDoc: doc,
      req,
      operation: 'update',
    } as never)
    expect(findByID).toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'businesses', id: 7 }),
    )
    expect(paths()).toEqual(expected)
  })

  it('reads a populated business too', async () => {
    await revalidateClosuresAfterChange({ doc: { business: { id: 7 } }, req } as never)
    expect(paths()).toEqual(expected)
  })

  it('rebuilds the listing page on delete', async () => {
    await revalidateClosuresAfterDelete({ doc: { id: 1, business: 7 }, req } as never)
    expect(paths()).toEqual(expected)
  })

  it('does not throw when the listing is gone', async () => {
    findByID.mockRejectedValue(new Error('not found'))
    await expect(
      revalidateClosuresAfterDelete({ doc: { business: 7 }, req } as never),
    ).resolves.toBeDefined()
    expect(paths()).toEqual([])
  })
})
