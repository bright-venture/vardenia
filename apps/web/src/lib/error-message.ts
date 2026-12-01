/**
 * Puts the real message back into an error answer that lost it (1 December
 * 2026).
 *
 * Payload turns a thrown error into `{ errors: [{ message }] }`, but only when
 * the error has a name; without one it answers "An unknown error occurred."
 * In the production build our APIErrors arrive with an empty name (the class
 * is bundled anonymously and Payload names errors after their class), so every
 * refusal a hook of ours throws, "This submission was rejected, so it cannot
 * be published", "Record the payment of the rest before publishing", showed
 * staff "An unknown error occurred." on staging and the live site. Found by
 * replaying the admin's save on staging: status 400, that body.
 *
 * Runs in Payload's global afterError hook (payload.config.ts). It changes the
 * answer only when Payload fell back to the unknown message AND the error is
 * one meant to be shown (Payload's own rule: marked public, or a status below
 * 500), so nothing private leaks.
 */

export const UNKNOWN_ERROR_MESSAGE = 'An unknown error occurred.'

interface ErrorLike {
  message?: unknown
  status?: unknown
  isPublic?: unknown
  data?: unknown
}

interface ErrorAnswer {
  errors?: { message?: unknown }[]
}

/** The answer with the error's own message, or null to leave Payload's as it is. */
export function restoredErrorAnswer(
  error: unknown,
  answer: unknown,
): { errors: { name: string; message: string; data?: Record<string, unknown> }[] } | null {
  const errors = (answer as ErrorAnswer | null)?.errors
  if (!Array.isArray(errors) || errors.length !== 1) return null
  if (errors[0]?.message !== UNKNOWN_ERROR_MESSAGE) return null

  const e = (error ?? {}) as ErrorLike
  const message = typeof e.message === 'string' ? e.message.trim() : ''
  if (!message) return null
  const status = typeof e.status === 'number' ? e.status : 500
  const shown = e.isPublic === true || (e.isPublic !== false && status < 500)
  if (!shown) return null

  // A validation error's field list, so the admin can mark the fields too.
  const data =
    e.data && typeof e.data === 'object' ? (e.data as Record<string, unknown>) : undefined
  return { errors: [{ name: 'APIError', message, ...(data ? { data } : {}) }] }
}
