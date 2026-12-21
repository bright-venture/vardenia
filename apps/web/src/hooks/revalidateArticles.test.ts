import { beforeEach, describe, expect, it, vi } from 'vitest'

const revalidatePath = vi.fn()
vi.mock('next/cache', () => ({ revalidatePath }))

const { revalidateArticlesAfterChange, revalidateArticlesAfterDelete } =
  await import('./revalidateArticles')

const change = (doc: object, previousDoc: object = {}) =>
  revalidateArticlesAfterChange({ doc, previousDoc } as never)

beforeEach(() => revalidatePath.mockClear())

/** Article edits clear the saved pages (14 December 2026: pages are kept a day). */
describe('clearing saved pages when an article changes', () => {
  it('clears every page when a published article is saved', async () => {
    await change({ _status: 'published' }, { _status: 'published' })
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
  })

  it('clears when an article is unpublished', async () => {
    await change({ _status: 'draft' }, { _status: 'published' })
    expect(revalidatePath).toHaveBeenCalledTimes(1)
  })

  it('clears nothing for a draft that was never published', async () => {
    await change({ _status: 'draft' }, { _status: 'draft' })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it('clears when a published article is deleted, and returns the document', async () => {
    const doc = { _status: 'published' }
    await expect(revalidateArticlesAfterDelete({ doc } as never)).resolves.toBe(doc)
    expect(revalidatePath).toHaveBeenCalledTimes(1)
  })
})
