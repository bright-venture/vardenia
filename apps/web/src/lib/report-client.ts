import * as Sentry from '@sentry/nextjs'
import { redact } from './redact'

/**
 * An unexpected failure in a form's own JavaScript, sent to Sentry from the
 * browser (restaurant booking Task 12, N3). Until now a failed fetch or a thrown
 * handler in the review or booking form was only an "error" line for the guest
 * and nothing for us.
 *
 * Not for expected refusals (a full table, a customer who may not review): those
 * are answers, not bugs. Only what the code did not expect.
 *
 * The SDK is already started by instrumentation-client with its privacy rules
 * (lib/sentry). The message is also cleaned here with lib/redact, before it
 * leaves the form, and the original stack is kept. Never throws: reporting must
 * not be what breaks a form.
 *
 * Two limits keep it quiet: a dropped connection (fetch's TypeError, an abort) is
 * the guest's Wi-Fi, not a bug, so it is skipped; and a page sends at most
 * MAX_PER_PAGE reports, each distinct source+message once.
 */
const MAX_PER_PAGE = 5
const sent = new Set<string>()

/** Test seam: a page load starts with nothing sent. */
export function resetReportClientForTests(): void {
  sent.clear()
}

const NETWORK_FAILURE = /failed to fetch|networkerror|load failed|network request failed/i

function isDroppedConnection(error: Error): boolean {
  return (
    error.name === 'AbortError' ||
    (error.name === 'TypeError' && NETWORK_FAILURE.test(error.message))
  )
}

export function reportClientError(error: unknown, source: string): void {
  try {
    const original = error instanceof Error ? error : new Error(String(error))
    if (isDroppedConnection(original)) return
    const message = redact(original.message)
    const key = `${source}|${message}`
    if (sent.has(key) || sent.size >= MAX_PER_PAGE) return
    sent.add(key)
    const clean = new Error(message)
    clean.name = original.name
    // Safe to keep the original stack: it holds file paths and frames, and the
    // message text the first line repeats is not read from it - the browser
    // SDK parses frames only and drops that first line, and the event's
    // exception.value (the cleaned message above) is scrubbed again by
    // lib/sentry scrubEvent before sending.
    if (original.stack) clean.stack = original.stack
    Sentry.captureException(clean, { tags: { source } })
  } catch {
    // Monitoring must never be the thing that fails.
  }
}
