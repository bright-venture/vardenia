import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlaceSubmission } from '@vardenia/core'

/**
 * Submit on the last step (2 December 2026): the one moment the listing is
 * made, with everything filled in, its places, its photos and the terms. The
 * check and the creation of the listing (startPlaceSubmission) are tested in
 * place-submission.test; here it is stood in by one that writes a listing into
 * the fake database the way it does, and the real finish runs after it.
 */

vi.mock('./report', () => ({ reportError: vi.fn(async () => {}) }))
vi.mock('./place-payment-notify', () => ({ notifyAfterChange: vi.fn(async () => {}) }))
vi.mock('./branches', async () => ({
  runInTransaction: (await import('./place-submission-fake')).runInFakeTransaction,
}))
vi.mock('./partner-lock', async () => ({
  advisoryLock: (await import('./place-submission-fake')).fakeAdvisoryLock,
  placeSubmissionLockKey: (id: number | string) => `lock-${id}`,
}))
const start = vi.hoisted(() => ({ fn: vi.fn() }))
vi.mock('./place-submission', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./place-submission')>()),
  startPlaceSubmission: (args: unknown) => start.fn(args),
}))

import { fakePayload, type FakePayload } from './place-submission-fake'
import { submitPlaceSubmission } from './place-submission-finish'
import { hashSessionToken } from './place-submission'

const TOKEN = 'tok-submit-1'
const NOW = new Date('2026-12-02T12:00:00.000Z')
const INPUT = { name: 'Cafe Nour', locale: 'en' } as unknown as PlaceSubmission

let f: FakePayload

function world(session: Record<string, unknown> = {}) {
  f = fakePayload({
    'place-upload-sessions': [
      {
        id: 9,
        tokenHash: hashSessionToken(TOKEN),
        expiresAt: '2026-12-03T12:00:00.000Z',
        createdAt: '2026-12-02T11:55:00.000Z',
        updatedAt: '2026-12-02T11:58:00.000Z',
        logo: 200,
        hero: 201,
        logoReceived: true,
        heroReceived: true,
        mediaIds: [200, 201],
        ...session,
      },
    ],
    issues: [{ id: 7, title: 'Summer 2027' }],
  })
}

/** Stands in for startPlaceSubmission: the listing with the photos, the session linked. */
function startWrites(over: Record<string, unknown> = {}) {
  start.fn.mockImplementation(
    async (args: { session: { id: number; logo: number; hero: number } }) => {
      const listing = await (
        f.payload as unknown as { create: (a: unknown) => Promise<{ id: number }> }
      ).create({
        collection: 'businesses',
        data: {
          name: 'Cafe Nour',
          logo: args.session.logo,
          heroImage: args.session.hero,
          submission: {
            status: 'incomplete',
            reference: 'VD-101',
            ownerName: 'Nour',
            ownerEmail: 'nour@example.com',
            payment: { price: 500, downpaymentAmount: 250 },
          },
          ...over,
        },
      })
      await f.payload.update({
        collection: 'place-upload-sessions',
        id: args.session.id,
        data: { business: listing.id },
      })
      return { ok: true, listingId: listing.id, reference: 'VD-101' }
    },
  )
}

const submit = (over: Record<string, unknown> = {}) =>
  submitPlaceSubmission({
    payload: f.payload,
    token: TOKEN,
    input: INPUT,
    acceptedTerms: true,
    now: NOW,
    ...over,
  })

beforeEach(() => {
  start.fn.mockReset()
})

describe('submitPlaceSubmission', () => {
  it('makes the listing from the form with both photos, sends it, closes the session', async () => {
    world()
    startWrites()
    expect(await submit()).toEqual({ ok: true, reference: 'VD-101' })
    expect(start.fn).toHaveBeenCalledWith(
      expect.objectContaining({ input: INPUT, session: { id: 9, logo: 200, hero: 201 } }),
    )
    const listing = f.row('businesses')
    expect(listing).toMatchObject({ logo: 200, heroImage: 201 })
    expect((listing.submission as { status: string }).status).toBe('awaiting_downpayment')
    expect(f.row('place-upload-sessions').closedAt).toBeTruthy()
  })

  it('makes nothing when the terms are not accepted', async () => {
    world()
    startWrites()
    expect(await submit({ acceptedTerms: false })).toEqual({
      ok: false,
      code: 'terms-not-accepted',
    })
    expect(start.fn).not.toHaveBeenCalled()
    expect(f.tables.businesses).toHaveLength(0)
  })

  it('makes nothing until both photos are in', async () => {
    world({ hero: null, heroReceived: false })
    startWrites()
    expect(await submit()).toEqual({ ok: false, code: 'photos-missing' })
    expect(start.fn).not.toHaveBeenCalled()
    expect(f.tables.businesses).toHaveLength(0)
  })

  it('passes a refused place back, with nothing made', async () => {
    world()
    start.fn.mockResolvedValue({
      ok: false,
      code: 'number-unavailable',
      message: 'taken',
      place: 1,
    })
    const out = await submit()
    expect(out).toMatchObject({
      ok: false,
      code: 'refused',
      refusal: { code: 'number-unavailable', place: 1 },
    })
    expect(f.tables.businesses).toHaveLength(0)
  })

  it('deletes the listing again when sending it fails, so Submit can be pressed again', async () => {
    world()
    // A listing that cannot be sent (no main photo on it): finish refuses.
    startWrites({ heroImage: null })
    const out = await submit()
    expect(out).toEqual({ ok: false, code: 'photos-missing' })
    expect(f.tables.businesses).toHaveLength(0)
    const session = f.row('place-upload-sessions')
    expect(session.business ?? null).toBeNull()
    // The photos still wait on the session for the next try.
    expect(session).toMatchObject({ logo: 200, hero: 201 })
  })

  it('a second Submit (a double click) makes no second listing, and answers the first', async () => {
    world()
    startWrites()
    await submit()
    expect(await submit()).toEqual({ ok: true, reference: 'VD-101' })
    expect(start.fn).toHaveBeenCalledTimes(1)
    expect(f.tables.businesses).toHaveLength(1)
  })

  it('an unknown or idle session is not found, with nothing made', async () => {
    world({ updatedAt: '2026-12-02T09:00:00.000Z' })
    startWrites()
    expect(await submit()).toEqual({ ok: false, code: 'not-found' })
    expect(await submit({ token: 'nope' })).toEqual({ ok: false, code: 'not-found' })
    expect(start.fn).not.toHaveBeenCalled()
  })
})
