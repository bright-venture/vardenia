import { describe, expect, it, vi } from 'vitest'
import { ownerListings } from './session'

const find = vi.hoisted(() => vi.fn())
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('../payload.config', () => ({ default: {} }))
vi.mock('payload', () => ({
  getPayload: async () => ({
    auth: async () => ({ user: { id: 42, collection: 'business-users', businesses: [1, 2] } }),
    find,
  }),
}))

describe('partner listing QR codes', () => {
  it('looks up active magazine codes by owned destination even when both listing links are missing', async () => {
    find
      .mockResolvedValueOnce({
        docs: [
          { id: 1, tier: 'bronze' },
          { id: 2, tier: 'silver' },
        ],
      })
      .mockResolvedValueOnce({
        docs: [
          { id: 10, business: 2, code: 'OLDEST' },
          { id: 11, business: 2, code: 'LATER' },
        ],
      })

    const places = await ownerListings()
    expect(find).toHaveBeenLastCalledWith(
      expect.objectContaining({
        collection: 'qr-codes',
        where: {
          business: { in: [1, 2] },
          active: { equals: true },
          targetType: { equals: 'business' },
          placement: { equals: 'magazine-page' },
        },
        sort: ['createdAt', 'id'],
      }),
    )
    expect(places).toMatchObject([
      { id: 1, includesQrCode: false, code: '' },
      { id: 2, includesQrCode: true, code: 'OLDEST' },
    ])
  })

  it('never shares a code between branches and prefers a valid assigned code over older duplicates', async () => {
    find
      .mockResolvedValueOnce({
        docs: [
          { id: 1, tier: 'gold', qrCode: 11 },
          { id: 2, tier: 'bronze', qrCode: { id: 11 } },
        ],
      })
      .mockResolvedValueOnce({ docs: [{ id: 10, business: 2, code: 'OLDER' }], hasNextPage: true })
      .mockResolvedValueOnce({
        docs: [
          { id: 11, business: { id: 2 }, code: 'ASSIGNED' },
          { id: 12, business: 2, code: 'NEWER' },
        ],
      })

    expect(await ownerListings()).toMatchObject([
      { id: 1, includesQrCode: true, code: '' },
      { id: 2, includesQrCode: false, code: 'ASSIGNED' },
    ])
  })
})
