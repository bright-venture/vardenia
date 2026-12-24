import { withRateLimit } from '../../../../../../../lib/rate-limit'
import { deliverIssuePdf } from '../../../../../../../lib/issue-pdf-delivery'
import { PIECE_BYTES, pieceNumber } from '../../../../../../../lib/edition-pieces'
import { reportError } from '../../../../../../../lib/report'

/** One piece of an issue's PDF, kept by the CDN and the browser. See lib/edition-pieces. */
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

interface Context {
  params: Promise<{ slug: string; version: string; piece: string }>
}

const MONTH = 60 * 60 * 24 * 30
const failed = (status: number) =>
  new Response('PDF unavailable', { status, headers: { 'Cache-Control': 'no-store' } })

const limitedPiece = withRateLimit(async (request, context) => {
  const { slug, version, piece } = await (context as Context).params
  const number = pieceNumber(piece)
  if (number === null) return failed(404)
  const begin = number * PIECE_BYTES
  try {
    const response = await deliverIssuePdf(
      new Request(request.url, {
        headers: { Range: `bytes=${begin}-${begin + PIECE_BYTES - 1}` },
        signal: request.signal,
      }),
      { params: Promise.resolve({ slug }) },
      () => {},
      version,
    )
    if (response.status !== 206) {
      await response.body?.cancel()
      // Past the end of the file, a replaced PDF, or storage not answering.
      return failed(response.status === 416 || response.status === 404 ? 404 : 502)
    }
    // Read whole before answering: a piece cut short must never be kept.
    const bytes = await response.arrayBuffer()
    return new Response(bytes, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(bytes.byteLength),
        'Cache-Control': `public, max-age=${MONTH}, immutable`,
        'Netlify-CDN-Cache-Control': `public, durable, max-age=${MONTH}, immutable`,
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    if (!request.signal.aborted)
      await reportError(error, { source: 'read.issue-piece', extra: { slug, piece } })
    return failed(502)
  }
}, 240)

export async function GET(request: Request, context: Context) {
  return limitedPiece(request, context as never)
}
