import { describe, expect, it, vi } from 'vitest'
import { fetchSuggestions } from './place-search'

describe('fetchSuggestions', () => {
  it('asks Google for Lebanon only and returns ids with labels', async () => {
    const fetcher = vi.fn(async () =>
      Response.json({
        suggestions: [
          { placePrediction: { placeId: 'P1', text: { text: 'Jounieh, Lebanon' } } },
          { queryPrediction: { text: { text: 'ignored' } } },
        ],
      }),
    )
    const r = await fetchSuggestions('Joun', { key: 'k', token: 't-123456', fetcher })
    expect(r).toEqual([{ placeId: 'P1', label: 'Jounieh, Lebanon' }])
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toMatchObject({
      includedRegionCodes: ['lb'],
      sessionToken: 't-123456',
    })
  })

  it('does not ask for fewer than three letters or without a key, and never throws', async () => {
    const fetcher = vi.fn(async () => Response.json({}))
    expect(await fetchSuggestions('Jo', { key: 'k', token: 't', fetcher })).toEqual([])
    expect(await fetchSuggestions('Jounieh', { key: '', token: 't', fetcher })).toEqual([])
    expect(fetcher).not.toHaveBeenCalled()
    const boom = vi.fn(async () => {
      throw new Error('x')
    })
    expect(await fetchSuggestions('Jounieh', { key: 'k', token: 't', fetcher: boom })).toEqual([])
  })
})
