import { PIECE_BYTES, type EditionPieces } from '../../lib/edition-pieces'

/**
 * Loads an issue PDF by byte ranges only (11 November 2026).
 *
 * # Why not let PDF.js decide
 *
 * PDF.js opens a URL with one plain request and switches to range requests
 * only if that response carries both `Content-Length` and `Accept-Ranges:
 * bytes`. The issue route (app/read/issue) streams from storage, and on
 * Netlify a streamed response goes out chunked, without a length. So PDF.js
 * never switched: it downloaded the whole file before showing the cover, which
 * for the 42 MB All Lebanon issue was about 37 seconds on 4G. The route itself
 * answers range requests correctly (206 with `Content-Range`).
 *
 * So the reader asks for the first chunk as a range, reads the total size from
 * `Content-Range`, and gives PDF.js a range transport that fetches every later
 * piece the same way. Only the pages being read are downloaded. If the first
 * range request does not come back as a 206, this returns null and the caller
 * opens the URL the old way.
 */

export const RANGE_CHUNK = PIECE_BYTES

/** How long one piece may take before it is asked for again. */
const PIECE_TIMEOUT = 60_000
/** Waits between tries, the last one repeated: a page comes when the connection does. */
const WAITS = [800, 2_000, 5_000, 10_000, 20_000]

/** The total size from a `Content-Range: bytes a-b/total` header. */
export function totalFromContentRange(value: string | null): number | null {
  const match = /^bytes \d+-\d+\/(\d+)$/.exec(value ?? '')
  if (!match) return null
  const total = Number(match[1])
  return Number.isSafeInteger(total) && total > 0 ? total : null
}

type RangeTransportClass = typeof import('pdfjs-dist').PDFDataRangeTransport

async function fetchRange(src: string, begin: number, end: number, signal: AbortSignal) {
  // `end` is exclusive, as PDF.js passes it; the header's is inclusive.
  const response = await fetch(src, {
    headers: { Range: `bytes=${begin}-${end - 1}` },
    signal,
    credentials: 'same-origin',
  })
  if (response.status !== 206) {
    await response.body?.cancel()
    throw new Error(`range request answered ${response.status}`)
  }
  return new Uint8Array(await response.arrayBuffer())
}

export async function openByRanges(
  Transport: RangeTransportClass,
  src: string,
  signal: AbortSignal,
): Promise<InstanceType<RangeTransportClass> | null> {
  const first = await fetch(src, {
    headers: { Range: `bytes=0-${RANGE_CHUNK - 1}` },
    signal,
    credentials: 'same-origin',
  })
  const total =
    first.status === 206 ? totalFromContentRange(first.headers.get('content-range')) : null
  if (total === null) {
    await first.body?.cancel()
    return null
  }
  const initial = new Uint8Array(await first.arrayBuffer())

  class IssueRanges extends Transport {
    override requestDataRange(begin: number, end: number) {
      // Three tries: a dropped piece on a phone connection would otherwise
      // leave a page waiting for good.
      const attempt = (left: number): Promise<void> =>
        fetchRange(src, begin, end, signal).then(
          (chunk) => this.onDataRange(begin, chunk),
          (error) => {
            if (signal.aborted || left <= 1) throw error
            return new Promise((resolve) => setTimeout(resolve, 800)).then(() => attempt(left - 1))
          },
        )
      void attempt(3).catch(() => {})
    }
  }
  return new IssueRanges(total, initial)
}

/** The piece is not there: the PDF was replaced while it was being read. */
class PieceGone extends Error {}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal.addEventListener('abort', stop, { once: true })
  })

/** One piece, whole, or an error. `retryAfter` is what a busy server asked for. */
async function fetchPiece({ base, total }: EditionPieces, piece: number, signal: AbortSignal) {
  const expected = Math.min(PIECE_BYTES, total - piece * PIECE_BYTES)
  const own = new AbortController()
  const stop = () => own.abort(signal.reason)
  if (signal.aborted) stop()
  signal.addEventListener('abort', stop, { once: true })
  const timer = setTimeout(() => own.abort(new Error('piece timed out')), PIECE_TIMEOUT)
  try {
    const response = await fetch(`${base}/${piece}.bin`, {
      signal: own.signal,
      credentials: 'same-origin',
    })
    if (response.status !== 200) {
      await response.body?.cancel()
      if (response.status === 404) throw new PieceGone(`piece ${piece} is gone`)
      const seconds = Number(response.headers.get('retry-after'))
      throw Object.assign(new Error(`piece ${piece} answered ${response.status}`), {
        retryAfter: seconds > 0 ? Math.min(seconds, 30) * 1000 : 0,
      })
    }
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.length !== expected) throw new Error(`piece ${piece} is ${bytes.length} bytes`)
    return bytes
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
  }
}

/**
 * Loads an issue PDF from its kept pieces (24 December 2026, lib/edition-pieces).
 *
 * Null when the first piece does not come, and the caller falls back to
 * ranges. After that a piece is asked for until it arrives, waiting longer each
 * time, because PDF.js has no way to be told that one failed: giving up left a
 * blank page for good. Only a replaced PDF stops it, through `onGone`.
 */
export async function openByPieces(
  Transport: RangeTransportClass,
  pieces: EditionPieces,
  signal: AbortSignal,
  onGone: () => void,
): Promise<InstanceType<RangeTransportClass> | null> {
  const initial = await fetchPiece(pieces, 0, signal).catch(() => null)
  if (!initial) return null

  const load = async (piece: number): Promise<Uint8Array> => {
    for (let tries = 0; ; tries++) {
      try {
        return await fetchPiece(pieces, piece, signal)
      } catch (error) {
        if (signal.aborted || error instanceof PieceGone) throw error
        const asked = (error as { retryAfter?: number }).retryAfter ?? 0
        await wait(Math.max(asked, WAITS[Math.min(tries, WAITS.length - 1)]!), signal)
      }
    }
  }

  class IssuePieces extends Transport {
    override requestDataRange(begin: number, end: number) {
      const first = Math.floor(begin / PIECE_BYTES)
      const last = Math.floor((end - 1) / PIECE_BYTES)
      const numbers = Array.from({ length: last - first + 1 }, (_, index) => first + index)
      void Promise.all(numbers.map(load)).then(
        (parts) => {
          // PDF.js wants the range it asked for in one answer.
          const joined = new Uint8Array(end - begin)
          parts.forEach((part, index) => {
            const at = (first + index) * PIECE_BYTES
            const from = Math.max(begin, at)
            const to = Math.min(end, at + part.length)
            joined.set(part.subarray(from - at, to - at), from - begin)
          })
          this.onDataRange(begin, joined)
        },
        () => {
          if (!signal.aborted) onGone()
        },
      )
    }
  }
  return new IssuePieces(pieces.total, initial)
}
