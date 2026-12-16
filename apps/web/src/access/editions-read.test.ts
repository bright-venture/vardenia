import { describe, expect, it, vi } from 'vitest'
import { editionsRead } from './editions-read'

/** Security audit, 16 December 2026: every uploaded PDF was listed publicly. */
const call = (user: unknown, docs: unknown[]) => {
  const find = vi.fn(async () => ({ docs }))
  const result = editionsRead({ req: { user, payload: { find } } } as never)
  return { result, find }
}

describe('editionsRead', () => {
  it('gives staff every PDF', async () => {
    const { result, find } = call({ id: 1, collection: 'users', roles: ['staff'] }, [])
    expect(await result).toBe(true)
    expect(find).not.toHaveBeenCalled()
  })

  it('shows everyone else only PDFs of issues whose date has come', async () => {
    const { result, find } = call(null, [{ digitalEdition: 4 }, { digitalEdition: { id: 9 } }])
    expect(await result).toEqual({ id: { in: [4, 9] } })
    const where = JSON.stringify((find.mock.calls[0] as unknown as [{ where: unknown }])[0].where)
    expect(where).toContain('"publishedAt":{"less_than_equal"')
    expect(where).toContain('"digitalEdition":{"exists":true}')
  })

  it('matches nothing when no issue is out', async () => {
    const { result } = call({ id: 4, collection: 'customers' }, [])
    expect(await result).toEqual({ id: { in: [0] } })
  })
})
