import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import { closuresForListing, upcomingClosures } from './upcoming-closures'

const payloadWith = (docs: { startsOn: string; endsOn: string }[]) => {
  const find = vi.fn(async () => ({ docs }))
  return { payload: { find } as unknown as Payload, find }
}

describe('upcomingClosures', () => {
  it('asks only for this business, ending today or later, in order, without access rules', async () => {
    const { payload, find } = payloadWith([])
    await upcomingClosures(payload, 7, '2026-08-10')
    const args = find.mock.calls[0] as unknown as [Record<string, unknown>]
    const q = args[0] as {
      collection: string
      overrideAccess: boolean
      sort: string
      limit: number
      where: unknown
    }
    expect(q.collection).toBe('closures')
    expect(q.overrideAccess).toBe(true)
    expect(q.sort).toBe('startsOn')
    expect(q.limit).toBe(20)
    expect(JSON.stringify(q.where)).toContain('"equals":7')
    expect(JSON.stringify(q.where)).toContain('{"greater_than_equal":"2026-08-10"}')
  })

  it('drops past closures and keeps one that ends today or is under way', async () => {
    const { payload } = payloadWith([
      { startsOn: '2026-08-01', endsOn: '2026-08-09' },
      { startsOn: '2026-08-05', endsOn: '2026-08-10' },
      { startsOn: '2026-08-12', endsOn: '2026-08-14' },
    ])
    const r = await upcomingClosures(payload, 7, '2026-08-10')
    expect(r.map((p) => p.endsOn)).toEqual(['2026-08-10', '2026-08-14'])
  })

  it('sorts by start date and caps at 20', async () => {
    const docs = Array.from({ length: 25 }, (_, i) => ({
      startsOn: `2026-09-${String(25 - i).padStart(2, '0')}`,
      endsOn: `2026-09-${String(25 - i).padStart(2, '0')}`,
    }))
    const { payload } = payloadWith(docs)
    const r = await upcomingClosures(payload, 7, '2026-08-10')
    expect(r).toHaveLength(20)
    expect(r[0]!.startsOn).toBe('2026-09-01')
  })

  it('treats a missing end date as a single day and skips rows without a start', async () => {
    const { payload } = payloadWith([
      { startsOn: '2026-08-12', endsOn: '' },
      { startsOn: '', endsOn: '' },
    ])
    expect(await upcomingClosures(payload, 7, '2026-08-10')).toEqual([
      { startsOn: '2026-08-12', endsOn: '2026-08-12' },
    ])
  })
})

describe('closuresForListing', () => {
  const closed = [{ startsOn: '2026-08-12', endsOn: '2026-08-14' }]

  it('reads and returns them for a bookable restaurant', async () => {
    const { payload, find } = payloadWith(closed)
    const r = await closuresForListing(
      async () => payload,
      { id: 7, subcategories: ['restaurants'], bookable: true },
      '2026-08-10',
    )
    expect(r).toEqual(closed)
    expect(find).toHaveBeenCalledOnce()
  })

  // Flipped in Task 12b: a hotel and a guest house ('getaways'; the old test
  // named 'guest-houses', which is not a real kind) now show their closed dates.
  it.each([['hotels'], ['getaways']])('reads and returns them for a bookable %s', async (sub) => {
    const { payload, find } = payloadWith(closed)
    const r = await closuresForListing(
      async () => payload,
      { id: 7, subcategories: [sub], bookable: true },
      '2026-08-10',
    )
    expect(r).toEqual(closed)
    expect(find).toHaveBeenCalledOnce()
  })

  it.each([['guided-tours'], ['car-rental'], ['guest-houses']])(
    'never reads anything for any other kind (%s)',
    async (sub) => {
      const { payload, find } = payloadWith(closed)
      const r = await closuresForListing(
        async () => payload,
        { id: 7, subcategories: [sub], bookable: true },
        '2026-08-10',
      )
      expect(r).toEqual([])
      expect(find).not.toHaveBeenCalled()
    },
  )

  it('shows nothing for a hotel with booking off', async () => {
    const { payload, find } = payloadWith(closed)
    expect(
      await closuresForListing(
        async () => payload,
        { id: 7, subcategories: ['hotels'], bookable: false },
        '2026-08-10',
      ),
    ).toEqual([])
    expect(find).not.toHaveBeenCalled()
  })

  it('shows nothing for a restaurant with booking off', async () => {
    const { payload, find } = payloadWith(closed)
    expect(
      await closuresForListing(
        async () => payload,
        { id: 7, subcategories: ['restaurants'], bookable: false },
        '2026-08-10',
      ),
    ).toEqual([])
    expect(find).not.toHaveBeenCalled()
  })

  it('shows nothing when the read fails', async () => {
    const payload = {
      find: vi.fn().mockRejectedValue(new Error('db')),
    } as unknown as Payload
    expect(
      await closuresForListing(
        async () => payload,
        { id: 7, subcategories: ['restaurants'], bookable: true },
        '2026-08-10',
      ),
    ).toEqual([])
  })
})
