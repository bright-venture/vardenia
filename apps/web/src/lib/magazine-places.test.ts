import { describe, expect, it } from 'vitest'
import { fakePayload } from './place-submission-fake'
import {
  findPlaces,
  heldPlaceNumbers,
  legacyPlace,
  placeWords,
  placesOf,
  releasePlaces,
  restorePlaces,
  takenReleasedNumbers,
  toPlaceRow,
} from './magazine-places'
import { deleteMagazinePlaces, syncMagazinePlaces } from '../hooks/syncMagazinePlaces'
import { syncQrPrintedIssues } from '../hooks/syncQrPrintedIssues'

/**
 * Magazine places (1 December 2026): the places one form reserves, each a
 * row of magazine-places, given back with the form and given again on a
 * re-open.
 */

const place = (id: number, over: Record<string, unknown> = {}) => ({
  id,
  business: 7,
  issue: 3,
  governorate: 'beirut',
  listingNumber: 10 + id,
  pageLayout: 'half-page',
  page: `Page ${id}`,
  price: 300,
  downpaymentAmount: 150,
  position: id,
  ...over,
})

const world = (places: Record<string, unknown>[], businesses: Record<string, unknown>[] = []) =>
  fakePayload({ 'magazine-places': places as never, businesses: businesses as never })

describe('reading places', () => {
  it('reads a row with its numbers, layout and text', () => {
    expect(toPlaceRow({ ...place(1), description: 'Hello', photo: 4 })).toMatchObject({
      id: 1,
      issue: 3,
      listingNumber: 11,
      releasedNumber: null,
      pageLayout: 'half-page',
      price: 300,
      description: 'Hello',
      photo: 4,
    })
  })

  it("reads a listing's own number as one place, and nothing without one", () => {
    expect(
      legacyPlace({
        issue: 5,
        listingNumber: 40,
        pageLayout: 'full-page',
        governorate: 'north-lebanon',
      }),
    ).toMatchObject({ id: null, issue: 5, listingNumber: 40, pageLayout: 'full-page' })
    expect(
      legacyPlace({
        issue: 5,
        listingNumber: null,
        submission: { payment: { lapsedListingNumber: 40 } },
      }),
    ).toMatchObject({ listingNumber: null, releasedNumber: 40 })
    expect(legacyPlace({ issue: 5, listingNumber: null })).toBeNull()
    expect(legacyPlace({ listingNumber: 40 })).toBeNull()
  })

  it("lists a business's places, or its own number for an older listing", async () => {
    const f = world([place(1), place(2), place(3, { business: 8 })])
    expect((await findPlaces(f.payload, 7)).map((p) => p.id)).toEqual([1, 2])
    expect(await placesOf(f.payload, { id: 9, issue: 3, listingNumber: 77 })).toMatchObject([
      { id: null, listingNumber: 77 },
    ])
  })

  it('counts the numbers places hold in a block, given-back ones not', async () => {
    const f = world([
      place(1),
      place(2, { listingNumber: null, releasedNumber: 12 }),
      place(3, { governorate: 'south-lebanon' }),
      place(4, { issue: 4 }),
    ])
    expect(await heldPlaceNumbers(f.payload, 3, { governorate: 'beirut' })).toEqual([11])
  })

  it('names a place the way staff read it', () => {
    expect(placeWords(toPlaceRow(place(1)), 'All Lebanon 2026')).toBe(
      'All Lebanon 2026 · Half page · Page 1 · No. 11',
    )
    expect(placeWords(toPlaceRow(place(1, { listingNumber: null, releasedNumber: 11 })))).toBe(
      'Half page · Page 1 · No. 11 (given back)',
    )
  })
})

describe('giving numbers back and again', () => {
  it('gives back every number, remembering each', async () => {
    const f = world([place(1), place(2), place(3, { business: 8 })])
    expect(await releasePlaces(f.payload, 7)).toBe(2)
    expect(f.row('magazine-places', 0)).toMatchObject({ listingNumber: null, releasedNumber: 11 })
    expect(f.row('magazine-places', 1)).toMatchObject({ listingNumber: null, releasedNumber: 12 })
    // Another business's place is untouched.
    expect(f.row('magazine-places', 2)).toMatchObject({ listingNumber: 13 })
    // Twice is harmless.
    expect(await releasePlaces(f.payload, 7)).toBe(0)
  })

  it('gives each number again, and says which were taken since', async () => {
    const f = world(
      [
        place(1, { listingNumber: null, releasedNumber: 11 }),
        place(2, { listingNumber: null, releasedNumber: 12 }),
        // Another form took 12 meanwhile.
        place(3, { business: 8, listingNumber: 12 }),
      ],
      // And a listing's own number holds 11 in another issue only: not a clash.
      [{ id: 20, issue: 4, listingNumber: 11 }],
    )
    expect(await takenReleasedNumbers(f.payload, 7)).toEqual([12])
    f.tables['magazine-places']!.splice(2, 1)
    expect(await takenReleasedNumbers(f.payload, 7)).toEqual([])
    expect(await restorePlaces(f.payload, 7)).toBe(2)
    expect(f.row('magazine-places', 0)).toMatchObject({ listingNumber: 11, releasedNumber: null })
  })

  it("counts a listing's own number in the same issue as taken", async () => {
    const f = world(
      [place(1, { listingNumber: null, releasedNumber: 11 })],
      [{ id: 20, issue: 3, listingNumber: 11 }],
    )
    expect(await takenReleasedNumbers(f.payload, 7)).toEqual([11])
  })
})

describe('hooks/syncMagazinePlaces', () => {
  const run = (f: ReturnType<typeof world>, doc: object, previousDoc: object) =>
    syncMagazinePlaces({
      doc: { id: 7, ...doc },
      previousDoc: { id: 7, ...previousDoc },
      operation: 'update',
      req: { payload: f.payload },
    } as never)

  it.each(['rejected', 'abandoned', 'lapsed'])(
    'gives the numbers back when the form is %s',
    async (status) => {
      const f = world([place(1), place(2)])
      await run(f, { submission: { status } }, { submission: { status: 'awaiting_downpayment' } })
      expect(f.tables['magazine-places']!.map((p) => p.listingNumber)).toEqual([null, null])
    },
  )

  it('gives them back when the listing is trashed or made a sample', async () => {
    const trashed = world([place(1)])
    await run(trashed, { deletedAt: '2026-12-01', submission: { status: 'pending' } }, {})
    expect(trashed.row('magazine-places').listingNumber).toBeNull()
    const sample = world([place(1)])
    await run(sample, { isSample: true }, {})
    expect(sample.row('magazine-places').listingNumber).toBeNull()
  })

  it('gives them again when a lapsed form is re-opened', async () => {
    const f = world([place(1, { listingNumber: null, releasedNumber: 11 })])
    await run(
      f,
      { submission: { status: 'awaiting_downpayment' } },
      { submission: { status: 'lapsed' } },
    )
    expect(f.row('magazine-places')).toMatchObject({ listingNumber: 11, releasedNumber: null })
  })

  it('leaves the places alone on any other write, and on a create', async () => {
    const f = world([place(1)])
    await run(
      f,
      { submission: { status: 'pending' } },
      { submission: { status: 'awaiting_downpayment' } },
    )
    await syncMagazinePlaces({
      doc: { id: 7, submission: { status: 'rejected' } },
      operation: 'create',
      req: { payload: f.payload },
    } as never)
    expect(f.row('magazine-places').listingNumber).toBe(11)
    expect(f.updates).toHaveLength(0)
  })

  it('deletes the places of a business deleted for good', async () => {
    const f = world([place(1), place(2, { business: 8 })])
    await deleteMagazinePlaces({ id: 7, req: { payload: f.payload } } as never)
    expect(f.tables['magazine-places']!.map((p) => p.id)).toEqual([2])
  })
})

describe('hooks/syncQrPrintedIssues', () => {
  const run = (f: ReturnType<typeof world>, doc: object, context = {}) =>
    syncQrPrintedIssues({
      doc: { id: 7, _status: 'published', qrCode: 50, ...doc },
      req: { payload: f.payload },
      context,
    } as never)

  it('prints the code in every issue the listing holds a place in', async () => {
    const f = world([place(1, { issue: 3 }), place(2, { issue: 4 }), place(3, { issue: 4 })])
    f.tables['qr-codes'] = [{ id: 50, issue: null, alsoPrintedIn: [] }] as never
    await run(f, {})
    expect(f.row('qr-codes')).toMatchObject({ issue: 3, alsoPrintedIn: [4] })
  })

  it('only adds: a first issue already set stays, and others are kept', async () => {
    const f = world([place(1, { issue: 3 }), place(2, { issue: 4 })])
    f.tables['qr-codes'] = [{ id: 50, issue: 9, alsoPrintedIn: [8] }] as never
    await run(f, {})
    expect(f.row('qr-codes')).toMatchObject({ issue: 9, alsoPrintedIn: [8, 3, 4] })
  })

  it('does nothing for a draft, a listing without a code or places, or a given-back place', async () => {
    const f = world([place(1, { listingNumber: null, releasedNumber: 11 })])
    f.tables['qr-codes'] = [{ id: 50, issue: null, alsoPrintedIn: [] }] as never
    await run(f, {})
    await run(f, { _status: 'draft' })
    await run(f, { qrCode: null })
    expect(f.updates).toHaveLength(0)
  })
})
