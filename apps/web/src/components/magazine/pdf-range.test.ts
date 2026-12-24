import { afterEach, describe, expect, it, vi } from 'vitest'
import { openByPieces, openByRanges, RANGE_CHUNK, totalFromContentRange } from './pdf-range'

/** Stand-in for PDF.js's PDFDataRangeTransport: records what it is given. */
class FakeTransport {
  ranges: [number, Uint8Array | null][] = []
  constructor(
    public length: number,
    public initialData: Uint8Array | null,
  ) {}
  onDataRange(begin: number, chunk: Uint8Array | null) {
    this.ranges.push([begin, chunk])
  }
  requestDataRange(begin: number, end: number): void {
    throw new Error(`not overridden (${begin}-${end})`)
  }
}
const Transport = FakeTransport as unknown as typeof import('pdfjs-dist').PDFDataRangeTransport

const partial = (start: number, bytes: number, total: number) =>
  new Response(new Uint8Array(bytes), {
    status: 206,
    headers: { 'Content-Range': `bytes ${start}-${start + bytes - 1}/${total}` },
  })

afterEach(() => vi.unstubAllGlobals())

describe('totalFromContentRange', () => {
  it('reads the total from a byte range', () => {
    expect(totalFromContentRange('bytes 0-1023/42112573')).toBe(42112573)
  })
  it('refuses anything else', () => {
    expect(totalFromContentRange(null)).toBeNull()
    expect(totalFromContentRange('bytes */500')).toBeNull()
    expect(totalFromContentRange('bytes 0-9/0')).toBeNull()
  })
})

describe('openByRanges', () => {
  it('opens with the first chunk and fetches later pieces as ranges', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const range = (init?.headers as Record<string, string>).Range!
      const [start, end] = range.slice(6).split('-').map(Number) as [number, number]
      return partial(start, end - start + 1, 5_000_000)
    })
    vi.stubGlobal('fetch', fetchMock)

    const transport = (await openByRanges(
      Transport,
      '/read/issue/x',
      new AbortController().signal,
    )) as unknown as FakeTransport
    expect(transport.length).toBe(5_000_000)
    expect(transport.initialData?.length).toBe(RANGE_CHUNK)
    expect(fetchMock.mock.calls[0]![1]!.headers).toEqual({ Range: `bytes=0-${RANGE_CHUNK - 1}` })

    // PDF.js passes an exclusive end; the header carries an inclusive one.
    transport.requestDataRange(2_000_000, 2_100_000)
    await vi.waitFor(() => expect(transport.ranges).toHaveLength(1))
    expect(fetchMock.mock.calls[1]![1]!.headers).toEqual({ Range: 'bytes=2000000-2099999' })
    expect(transport.ranges[0]![0]).toBe(2_000_000)
    expect(transport.ranges[0]![1]?.length).toBe(100_000)
  })

  it('gives up, so the reader can open the plain URL, when ranges are not answered', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Uint8Array(10), { status: 200 })),
    )
    expect(await openByRanges(Transport, '/read/issue/x', new AbortController().signal)).toBeNull()
  })

  it('retries a piece that failed once', async () => {
    let calls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        calls += 1
        if (calls === 2) return new Response(null, { status: 502 })
        const range = (init?.headers as Record<string, string>).Range!
        const [start, end] = range.slice(6).split('-').map(Number) as [number, number]
        return partial(start, end - start + 1, 5_000_000)
      }),
    )
    const transport = (await openByRanges(
      Transport,
      '/x',
      new AbortController().signal,
    )) as unknown as FakeTransport
    transport.requestDataRange(3_000_000, 3_000_100)
    await vi.waitFor(() => expect(transport.ranges).toHaveLength(1), { timeout: 3000 })
    expect(calls).toBe(3)
  })
})

describe('openByPieces', () => {
  const total = RANGE_CHUNK * 3 + 500
  const pieces = { base: '/read/issue/x/pieces/v1', total }
  /** Byte n of the file is n % 251, so a wrongly joined piece shows. */
  const file = (from: number, to: number) =>
    Uint8Array.from({ length: to - from }, (_, index) => (from + index) % 251)
  const serve = (url: string) => {
    const piece = Number(/\/(\d+)\.bin$/.exec(url)![1])
    return new Response(
      file(piece * RANGE_CHUNK, Math.min(total, (piece + 1) * RANGE_CHUNK)) as never,
    )
  }
  const open = async (gone = vi.fn()) =>
    (await openByPieces(
      Transport,
      pieces,
      new AbortController().signal,
      gone,
    )) as unknown as FakeTransport

  it('joins the pieces into exactly the bytes asked for', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => serve(url)),
    )
    const transport = await open()
    expect(transport.length).toBe(total)
    transport.requestDataRange(RANGE_CHUNK, total)
    transport.requestDataRange(RANGE_CHUNK + 10, RANGE_CHUNK * 2 + 20)
    await vi.waitFor(() => expect(transport.ranges).toHaveLength(2))
    const got = new Map(transport.ranges)
    expect(Buffer.compare(got.get(RANGE_CHUNK)!, file(RANGE_CHUNK, total))).toBe(0)
    expect(
      Buffer.compare(got.get(RANGE_CHUNK + 10)!, file(RANGE_CHUNK + 10, RANGE_CHUNK * 2 + 20)),
    ).toBe(0)
  })

  it('returns null when the first piece does not come, so ranges take over', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 404 })),
    )
    expect(await open()).toBeNull()
  })

  it('refuses a piece cut short', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Uint8Array(10))),
    )
    expect(await open()).toBeNull()
  })

  it('keeps asking until the piece arrives', async () => {
    vi.useFakeTimers()
    try {
      let failures = 6
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) =>
          url.endsWith('/2.bin') && failures-- > 0
            ? new Response(null, { status: 503, headers: { 'Retry-After': '5' } })
            : serve(url),
        ),
      )
      const gone = vi.fn()
      const transport = await open(gone)
      transport.requestDataRange(RANGE_CHUNK * 2, RANGE_CHUNK * 3)
      await vi.advanceTimersByTimeAsync(4_000)
      expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(120_000)
      expect(transport.ranges).toHaveLength(1)
      expect(gone).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says so when the PDF was replaced while being read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/0.bin') ? serve(url) : new Response(null, { status: 404 }),
      ),
    )
    const gone = vi.fn()
    const transport = await open(gone)
    transport.requestDataRange(RANGE_CHUNK, RANGE_CHUNK * 2)
    await vi.waitFor(() => expect(gone).toHaveBeenCalledOnce())
    expect(transport.ranges).toHaveLength(0)
  })
})
