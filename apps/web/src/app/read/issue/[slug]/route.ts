import { withRateLimit } from '../../../../lib/rate-limit'
import { deliverIssuePdf, unavailable } from '../../../../lib/issue-pdf-delivery'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Ranges require several requests per page, not one request per book. The budget
// remains per IP/server instance; stream slots are held until EOF/cancel/timeout.
let activeStreams = 0
const limitedDelivery = withRateLimit(async (request, context) => {
  if (activeStreams >= 8)
    return new Response('Reader busy; please retry', {
      status: 503,
      headers: { 'Retry-After': '5', 'Cache-Control': 'no-store' },
    })
  activeStreams++
  let released = false
  const release = () => {
    if (!released) {
      released = true
      activeStreams--
    }
  }
  try {
    const response = await deliverIssuePdf(
      request,
      context as { params: Promise<{ slug: string }> },
      release,
    )
    if (response.status !== 200 && response.status !== 206) release()
    return response
  } catch {
    release()
    return unavailable()
  }
}, 240)
export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  return limitedDelivery(request, context as never)
}

// Next's implicit HEAD handling must not leave an unread stream holding a slot.
// Inspect the same safe representation, then explicitly cancel its body.
export async function HEAD(request: Request, context: { params: Promise<{ slug: string }> }) {
  const headers = new Headers(request.headers)
  headers.delete('range')
  const response = await GET(new Request(request, { method: 'GET', headers }), context)
  await response.body?.cancel()
  return new Response(null, { status: response.status, headers: response.headers })
}
