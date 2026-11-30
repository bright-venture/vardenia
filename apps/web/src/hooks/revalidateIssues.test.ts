import { existsSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Editions } from '../collections/Editions'
import { Issues } from '../collections/Issues'
import { markMediaAttached } from './markMediaAttached'
import {
  ISSUE_PAGES,
  revalidateIssuesAfterChange,
  revalidateIssuesAfterDelete,
} from './revalidateIssues'

const { revalidatePath } = vi.hoisted(() => ({ revalidatePath: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath }))

beforeEach(() => {
  revalidatePath.mockReset()
})

describe('issue pages are cleared when an issue or its PDF changes', () => {
  it('is registered on issues (beside markMediaAttached) and on magazine PDFs', () => {
    expect(Issues.hooks?.afterChange).toContain(markMediaAttached)
    expect(Issues.hooks?.afterChange).toContain(revalidateIssuesAfterChange)
    expect(Issues.hooks?.afterDelete).toContain(revalidateIssuesAfterDelete)
    expect(Editions.hooks?.afterChange).toContain(revalidateIssuesAfterChange)
    expect(Editions.hooks?.afterDelete).toContain(revalidateIssuesAfterDelete)
  })

  /**
   * A pattern names a route file; one that matches no page clears nothing, and
   * silently. Each must be a real page.tsx under app/.
   */
  it('names only routes that exist', () => {
    for (const route of ISSUE_PAGES) {
      const file = new URL(`../app${route}/page.tsx`, import.meta.url)
      expect(existsSync(file), route).toBe(true)
    }
  })

  it.each(['create', 'update'] as const)(
    'clears the home, magazine, archive and every issue page after %s',
    async (operation) => {
      const doc = Object.freeze({ id: 1, slug: 'all-lebanon-2026' })
      expect(await revalidateIssuesAfterChange({ doc, operation } as never)).toBe(doc)
      expect(revalidatePath.mock.calls).toEqual(ISSUE_PAGES.map((route) => [route, 'page']))
    },
  )

  it('clears them after a delete', async () => {
    const doc = Object.freeze({ id: 1 })
    expect(await revalidateIssuesAfterDelete({ doc } as never)).toBe(doc)
    expect(revalidatePath).toHaveBeenCalledTimes(ISSUE_PAGES.length)
  })

  it.each([revalidateIssuesAfterChange, revalidateIssuesAfterDelete])(
    'never fails the save outside a Next request',
    async (hook) => {
      revalidatePath.mockImplementation(() => {
        throw new Error('Test: no Next request cache')
      })
      const doc = Object.freeze({ id: 1 })
      await expect(hook({ doc } as never)).resolves.toBe(doc)
    },
  )
})
