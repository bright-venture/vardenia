import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LOCALES } from '@vardenia/i18n'
import { Businesses } from '../collections/Businesses'
import {
  listingPaths,
  revalidateListingsAfterChange,
  revalidateListingsAfterDelete,
} from './revalidateListings'

const { revalidateTag, revalidatePath } = vi.hoisted(() => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidateTag, revalidatePath }))

beforeEach(() => {
  revalidateTag.mockReset()
  revalidatePath.mockReset()
})

const tags = () => revalidateTag.mock.calls.map(([tag]) => tag)
const paths = () => revalidatePath.mock.calls.map(([path]) => path)

describe('listing cache invalidation', () => {
  it('stays registered on the listings collection', () => {
    expect(Businesses.hooks?.afterChange).toContain(revalidateListingsAfterChange)
    expect(Businesses.hooks?.afterDelete).toContain(revalidateListingsAfterDelete)
  })

  it('names the bare English address and every language prefix, once per slug', () => {
    const result = listingPaths(['watar', 'watar', null, undefined, ''])
    expect(result).toEqual([
      '/directory/watar',
      ...LOCALES.map((locale) => `/${locale}/directory/watar`),
    ])
  })

  it('rebuilds a listing page whose title changed, and leaves QR destinations alone', async () => {
    const doc = { id: 1, slug: 'rashfet-bon', name: 'Rashfet Bann', _status: 'published' }
    const previousDoc = { ...doc, name: 'Rashfet Bon' }
    expect(await revalidateListingsAfterChange({ doc, previousDoc } as never)).toBe(doc)
    expect(paths()).toContain('/directory/rashfet-bon')
    expect(paths()).toContain('/ar/directory/rashfet-bon')
    expect(tags()).toEqual(['businesses'])
  })

  it.each([
    ['booking switch', { booking: { enabled: true } }, { booking: { enabled: false } }],
    ['cancellation notice', { booking: { cancellationNoticeHours: 24 } }, { booking: {} }],
    ['duration mode', { booking: { durationMode: 'fixed' } }, { booking: {} }],
    ['opening hours', { openingHours: [{ day: 'mon' }] }, { openingHours: [] }],
    ['seating areas', { seatingAreas: [{ name: 'Terrace' }] }, { seatingAreas: [] }],
    ['menu', { menu: 5 }, { menu: null }],
    ['description', { description: 'New' }, { description: 'Old' }],
  ])(
    'a %s edit rebuilds the page at every language and clears the directory cache',
    async (_name, change, before) => {
      const base = { id: 1, slug: 'watar', _status: 'published' }
      await revalidateListingsAfterChange({
        doc: { ...base, ...change },
        previousDoc: { ...base, ...before },
      } as never)
      expect(paths()).toEqual(listingPaths(['watar']))
      expect(tags()).toEqual(['businesses'])
    },
  )

  it('rebuilds both addresses and clears QR destinations when the slug changes', async () => {
    const doc = { id: 1, slug: 'rashfet-bann', _status: 'published' }
    const previousDoc = { ...doc, slug: 'rashfet-bon' }
    await revalidateListingsAfterChange({ doc, previousDoc } as never)
    expect(paths()).toContain('/directory/rashfet-bann')
    expect(paths()).toContain('/directory/rashfet-bon')
    expect(tags()).toContain('qr-codes')
    expect(revalidateTag).toHaveBeenCalledWith('qr-codes', { expire: 0 })
  })

  it('clears QR destinations when a listing is published or unpublished', async () => {
    const doc = { id: 1, slug: 'watar', _status: 'draft' }
    await revalidateListingsAfterChange({
      doc,
      previousDoc: { ...doc, _status: 'published' },
    } as never)
    expect(tags()).toContain('qr-codes')
  })

  it('clears the deleted listing page and QR destinations', async () => {
    const doc = { id: 1, slug: 'watar' }
    expect(await revalidateListingsAfterDelete({ doc } as never)).toBe(doc)
    expect(paths()).toContain('/directory/watar')
    expect(tags()).toEqual(['businesses', 'qr-codes'])
  })

  it('does not fail a save outside the Next request runtime', async () => {
    revalidateTag.mockImplementation(() => {
      throw new Error('Test: no Next request cache')
    })
    revalidatePath.mockImplementation(() => {
      throw new Error('Test: no Next request cache')
    })
    const doc = { id: 1, slug: 'new', _status: 'published' }
    await expect(
      revalidateListingsAfterChange({ doc, previousDoc: { slug: 'old' } } as never),
    ).resolves.toBe(doc)
    await expect(revalidateListingsAfterDelete({ doc } as never)).resolves.toBe(doc)
  })
})

/** 14 December 2026: internal saves no longer empty the public caches. */
describe('only a change a visitor can see clears the caches', () => {
  const base = {
    id: 1,
    slug: 'watar',
    _status: 'published',
    name: 'Watar',
    submission: { status: 'approved', payment: { stage: 'fully_paid' } },
  }

  it.each([
    ['the QR code link', { qrCode: 9 }],
    ['internal notes', { internalNotes: 'call back' }],
    [
      'the payment bookkeeping',
      { submission: { status: 'approved', payment: { stage: 'refund_due' } } },
    ],
    ['only the save time', { updatedAt: '2026-12-14T10:00:00.000Z' }],
  ])('%s: nothing is cleared', async (_name, change) => {
    await revalidateListingsAfterChange({ doc: { ...base, ...change }, previousDoc: base } as never)
    expect(tags()).toEqual([])
    expect(paths()).toEqual([])
  })

  it('the form status still clears (the magazine preview shows live forms)', async () => {
    await revalidateListingsAfterChange({
      doc: { ...base, submission: { status: 'lapsed' } },
      previousDoc: base,
    } as never)
    expect(tags()).toEqual(['businesses'])
  })

  it('a new listing (no previous doc) clears', async () => {
    await revalidateListingsAfterChange({ doc: base, previousDoc: undefined } as never)
    expect(tags()).toContain('businesses')
  })

  it('the same values in another key order do not clear', async () => {
    await revalidateListingsAfterChange({
      doc: { booking: { enabled: true, mode: 'x' }, ...base },
      previousDoc: { ...base, booking: { mode: 'x', enabled: true } },
    } as never)
    expect(tags()).toEqual([])
  })
})
