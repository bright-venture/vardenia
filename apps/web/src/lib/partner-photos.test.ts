import { describe, expect, it, vi } from 'vitest'

vi.mock('./report', () => ({ reportError: vi.fn(async () => {}) }))

import { fakePayload } from './place-submission-fake'
import { listingsNeedingPhotos, needsPhotos, openOwnerPhotoLink } from './partner-photos'

/** The partner dashboard's photo step (8 December 2026). */

const world = () =>
  fakePayload({
    businesses: [
      // Published without photos: asked for.
      { id: 1, name: 'Cafe One', submission: { status: 'approved' } },
      // Paid, logo only: asked for.
      { id: 2, name: 'Cafe Two', logo: 10, submission: { status: 'paid' } },
      // Both photos: done.
      { id: 3, name: 'Cafe Three', logo: 11, heroImage: 12, submission: { status: 'approved' } },
      // Rejected: no longer asked.
      { id: 4, name: 'Cafe Four', submission: { status: 'rejected' } },
      // Someone else's listing.
      { id: 5, name: 'Other', submission: { status: 'approved' } },
    ],
  })

describe('needsPhotos', () => {
  it('asks while a photo is missing and the listing is sent or published', () => {
    expect(needsPhotos({ id: 1, submission: { status: 'approved' } })).toBe(true)
    expect(needsPhotos({ id: 1, logo: 1, submission: { status: 'paid' } })).toBe(true)
    expect(needsPhotos({ id: 1, logo: 1, heroImage: 2, submission: { status: 'approved' } })).toBe(
      false,
    )
    expect(needsPhotos({ id: 1, submission: { status: 'rejected' } })).toBe(false)
    expect(needsPhotos({ id: 1, submission: null })).toBe(false)
  })
})

describe('listingsNeedingPhotos', () => {
  it("lists only the owner's listings still missing photos", async () => {
    const f = world()
    expect(await listingsNeedingPhotos(f.payload, [1, 2, 3, 4])).toEqual([
      { id: 1, name: 'Cafe One' },
      { id: 2, name: 'Cafe Two' },
    ])
    expect(await listingsNeedingPhotos(f.payload, [])).toEqual([])
  })
})

describe('openOwnerPhotoLink', () => {
  it('opens a photo link for an owned listing that needs photos', async () => {
    const f = world()
    const outcome = await openOwnerPhotoLink({
      payload: f.payload,
      businessIds: [1, 2],
      businessId: 2,
      locale: 'ar',
    })
    expect(outcome.ok).toBe(true)
    if (outcome.ok) expect(outcome.url).toMatch(/later=1/)
    const sessions = f.tables['place-upload-sessions'] ?? []
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({ business: 2, purpose: 'later', logoReceived: true })
  })

  it("refuses someone else's listing as not found, and opens nothing", async () => {
    const f = world()
    expect(
      await openOwnerPhotoLink({ payload: f.payload, businessIds: [1], businessId: 5 }),
    ).toEqual({ ok: false, status: 404, code: 'not-found' })
    expect(f.tables['place-upload-sessions'] ?? []).toHaveLength(0)
  })

  it('refuses a listing that already has its photos', async () => {
    const f = world()
    expect(
      await openOwnerPhotoLink({ payload: f.payload, businessIds: [3], businessId: 3 }),
    ).toEqual({ ok: false, status: 409, code: 'not-needed' })
  })
})
