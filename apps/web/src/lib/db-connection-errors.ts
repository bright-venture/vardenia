/**
 * Telling a dropped database connection apart from a real query error
 * (16 December 2026, Sentry JAVASCRIPT-NEXTJS-P, N, D and 7).
 *
 * The listing counts failed this way on a freshly started server copy: no
 * connection to Supabase within the pool's 15 seconds, or a pooled connection
 * that had died while idle. The page still showed, without its counts. These
 * are the network's, not ours, so they are reported as warnings; a broken
 * query (a renamed column) stays an error.
 *
 * - `dead`: the socket was already gone (EPIPE, reset, terminated
 *   unexpectedly). It fails at once, so one more try on a fresh connection
 *   is cheap and usually works.
 * - `timeout`: no connection within the pool's wait. That wait has already
 *   cost the reader up to 15 seconds, so it is not tried again.
 */
export type ConnectionDrop = 'dead' | 'timeout'

const DEAD_CODES = new Set(['EPIPE', 'ECONNRESET', 'ECONNABORTED'])

export function connectionDrop(error: unknown): ConnectionDrop | null {
  if (!error || typeof error !== 'object') return null
  const { code, message } = error as { code?: unknown; message?: unknown }
  const text = typeof message === 'string' ? message.toLowerCase() : ''
  if (typeof code === 'string' && DEAD_CODES.has(code)) return 'dead'
  if (text.includes('connection terminated unexpectedly')) return 'dead'
  if (text.includes('write epipe') || text.includes('read econnreset')) return 'dead'
  if (text.includes('timeout exceeded when trying to connect')) return 'timeout'
  if (text.includes('connection terminated due to connection timeout')) return 'timeout'
  // Supabase's pooler giving up on its own login to Postgres (Sentry
  // JAVASCRIPT-NEXTJS-V, 21 December 2026): busy, not a broken query.
  if (text.includes('eauthtimeout')) return 'timeout'
  if (typeof code === 'string' && code === 'ETIMEDOUT') return 'timeout'
  return null
}

/** Runs `fn`, and once more if it failed on a dead connection. */
export async function retryDeadConnection<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    if (connectionDrop(error) !== 'dead') throw error
    return await fn()
  }
}
