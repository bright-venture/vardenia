import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { find } = vi.hoisted(() => ({ find: vi.fn() }))
vi.mock('payload', () => ({ getPayload: async () => ({ find }) }))
vi.mock('../../../../../../../payload.config', () => ({ default: {} }))
import { GET } from './route'
import { __resetRateLimit } from '../../../../../../../lib/rate-limit'
import { editionVersion, PIECE_BYTES } from '../../../../../../../lib/edition-pieces'

const media = {
  id: 3,
  updatedAt: '2026-12-01T10:00:00.000Z',
  mimeType: 'application/pdf',
  url: 'https://storage.example/public/media/a.pdf',
  filename: 'a.pdf',
}
const total = PIECE_BYTES + 100
const version = editionVersion(media)!
const call = (piece: string, asked = version) =>
  GET(new Request(`http://localhost/read/issue/x/pieces/${asked}/${piece}`), {
    params: Promise.resolve({ slug: 'x', version: asked, piece }),
  })

beforeEach(() => {
  __resetRateLimit()
  vi.stubEnv('MEDIA_STORAGE_ADAPTER', 's3')
  vi.stubEnv('S3_PUBLIC_BASE_URL', 'https://storage.example/public/media')
  vi.stubEnv('S3_ENDPOINT', '')
  find.mockResolvedValue({ docs: [{ digitalEdition: media }] })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: URL, init: RequestInit) => {
      const [start, end] = (init.headers as Record<string, string>)
        .Range!.slice(6)
        .split('-')
        .map(Number) as [number, number]
      if (start >= total) return new Response(null, { status: 416 })
      const last = Math.min(end, total - 1)
      const bytes = new Uint8Array(last - start + 1)
      if (start === 0) bytes.set(new TextEncoder().encode('%PDF-'))
      return new Response(bytes, {
        status: 206,
        headers: {
          'content-range': `bytes ${start}-${last}/${total}`,
          'content-length': String(bytes.length),
        },
      })
    }),
  )
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('a piece of a magazine PDF', () => {
  it('is an ordinary file that browsers and the CDN keep', async () => {
    const first = await call('0.bin')
    expect(first.status).toBe(200)
    expect(first.headers.get('cache-control')).toContain('immutable')
    expect(first.headers.get('netlify-cdn-cache-control')).toContain('durable')
    expect((await first.arrayBuffer()).byteLength).toBe(PIECE_BYTES)
    expect((await (await call('1.bin')).arrayBuffer()).byteLength).toBe(100)
  })
  it('never keeps a refusal: past the end, an old version, not a piece', async () => {
    for (const response of [
      await call('2.bin'),
      await call('0.bin', '3-old'),
      await call('zero.bin'),
    ]) {
      expect(response.status).toBe(404)
      expect(response.headers.get('cache-control')).toBe('no-store')
    }
  })
  it('never keeps a failure or a piece cut short', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 500 }))
    expect((await call('0.bin')).status).toBe(502)
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(new TextEncoder().encode('%PDF-short'), {
        status: 206,
        headers: { 'content-range': `bytes 0-${PIECE_BYTES - 1}/${total}` },
      }),
    )
    const cut = await call('0.bin')
    expect(cut.status).toBe(502)
    expect(cut.headers.get('cache-control')).toBe('no-store')
  })
})
