import type { EmailAdapter } from 'payload'

/**
 * Waits and sends again when the SMTP server says it is being sent to too fast.
 *
 * Only for the SMTP path, which is Mailtrap's test inbox on staging and local
 * dev (10 December 2026). Its free plan refuses a second message that follows
 * the first within about a second ("550 5.7.0 Too many emails per second"), and
 * the site sends in pairs: a new Event Staff request emails the team and then
 * the guest, a cancellation the same. Without this the second email of every
 * pair was lost, so testers never saw it. Resend and production are untouched.
 *
 * Short waits, because the guest's request is waiting on the send and a
 * serverless function has a time limit: about six seconds in all.
 */
export const SMTP_RETRY_DELAYS_MS = [2000, 4000] as const

export function isTooFastError(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error ?? '')
  return /too many emails per second|too many messages|rate limit/i.test(text)
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export function withSmtpRetry<T extends EmailAdapter<unknown>>(
  adapter: T,
  delays: readonly number[] = SMTP_RETRY_DELAYS_MS,
  sleep: (ms: number) => Promise<void> = wait,
): T {
  const wrapped: EmailAdapter<unknown> = (args) => {
    const initialised = adapter(args)
    const send = initialised.sendEmail
    return {
      ...initialised,
      sendEmail: async (message) => {
        for (let attempt = 0; ; attempt += 1) {
          try {
            return await send(message)
          } catch (error) {
            const delay = delays[attempt]
            if (delay === undefined || !isTooFastError(error)) throw error
            await sleep(delay)
          }
        }
      },
    }
  }
  return wrapped as T
}
