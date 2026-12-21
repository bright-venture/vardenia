import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }))
vi.mock('react', async (orig) => ({
  ...(await orig<typeof import('react')>()),
  cache: (fn: unknown) => fn,
}))
vi.mock('../payload.config', () => ({ default: {} }))
vi.mock('./db', () => ({ rawDb: vi.fn() }))

const payload = { find: vi.fn(), findByID: vi.fn() }
vi.mock('payload', () => ({ getPayload: vi.fn(async () => payload) }))

import { findListingBySlug } from './listings'

const photo = (id: number) => ({ id, url: `https://files.example/${id}.webp`, alt: `photo ${id}` })

beforeEach(() => {
  payload.find.mockReset()
  payload.findByID.mockReset()
})

/** The three reads a listing page makes: the listing, its gallery ids, the photos. */
const wire = (galleryIds: number[] | null, photosFound: number[]) => {
  payload.find.mockImplementation(async (args: { collection: string }) => {
    if (args.collection === 'businesses')
      return { docs: [{ id: 7, slug: 'qa', heroImage: photo(1) }] }
    return { docs: photosFound.map(photo) }
  })
  payload.findByID.mockResolvedValue({ id: 7, gallery: galleryIds })
}

describe('findListingBySlug gallery', () => {
  it('reads every gallery photo in one query, in the owner’s order', async () => {
    wire([30, 10, 20], [10, 20, 30])
    const listing = await findListingBySlug('qa', 'en')

    expect((listing?.gallery as { id: number }[]).map((p) => p.id)).toEqual([30, 10, 20])
    const mediaReads = payload.find.mock.calls.filter(([a]) => a.collection === 'media')
    expect(mediaReads).toHaveLength(1)
    expect(mediaReads[0]![0].where).toEqual({ id: { in: [30, 10, 20] } })
  })

  it('leaves the gallery out of the listing read itself (that is what loaded one photo per query)', async () => {
    wire([10], [10])
    await findListingBySlug('qa', 'en')
    const listingRead = payload.find.mock.calls.find(([a]) => a.collection === 'businesses')![0]
    expect(listingRead.select.gallery).toBe(false)
  })

  it('reads photos with the public access rules and no deeper than the ids', async () => {
    wire([10], [10])
    await findListingBySlug('qa', 'en')
    const mediaRead = payload.find.mock.calls.find(([a]) => a.collection === 'media')![0]
    expect(mediaRead.overrideAccess).toBe(false)
    expect(mediaRead.depth).toBe(0)
    expect(payload.findByID.mock.calls[0]![0].overrideAccess).toBe(false)
  })

  it('drops a photo the public may not see, instead of leaving a hole', async () => {
    wire([10, 20, 30], [10, 30])
    const listing = await findListingBySlug('qa', 'en')
    expect((listing?.gallery as { id: number }[]).map((p) => p.id)).toEqual([10, 30])
  })

  it('a listing with no gallery makes no photo query at all', async () => {
    wire(null, [])
    const listing = await findListingBySlug('qa', 'en')
    expect(listing?.gallery).toEqual([])
    expect(payload.find.mock.calls.filter(([a]) => a.collection === 'media')).toHaveLength(0)
  })

  it('an unknown listing stays null and reads no gallery', async () => {
    payload.find.mockResolvedValue({ docs: [] })
    expect(await findListingBySlug('missing', 'en')).toBeNull()
    expect(payload.findByID).not.toHaveBeenCalled()
  })
})
