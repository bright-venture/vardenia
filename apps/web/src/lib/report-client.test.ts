import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))

const Sentry = await import('@sentry/nextjs')
const { reportClientError, resetReportClientForTests } = await import('./report-client')

beforeEach(() => {
  vi.mocked(Sentry.captureException).mockClear()
  resetReportClientForTests()
})

describe('reportClientError (Task 12, N3)', () => {
  it('sends the real error with a source tag, keeping its stack', () => {
    const original = new Error('boom')
    reportClientError(original, 'review.form')
    const [sent, hint] = vi.mocked(Sentry.captureException).mock.calls[0]!
    expect((sent as Error).stack).toBe(original.stack)
    expect(hint).toMatchObject({ tags: { source: 'review.form' } })
  })

  it('strips an email address from the message (lib/redact)', () => {
    reportClientError(new Error('failed for sami@example.com'), 'booking.form')
    const [sent] = vi.mocked(Sentry.captureException).mock.calls[0]!
    expect((sent as Error).message).not.toContain('sami@example.com')
  })

  it('wraps a non-Error value rather than sending nothing', () => {
    reportClientError('plain string', 'booking.form')
    const [sent] = vi.mocked(Sentry.captureException).mock.calls[0]!
    expect(sent).toBeInstanceOf(Error)
  })

  it('never throws, even when Sentry does', () => {
    vi.mocked(Sentry.captureException).mockImplementationOnce(() => {
      throw new Error('sentry down')
    })
    expect(() => reportClientError(new Error('x'), 'review.form')).not.toThrow()
  })
})

describe('reportClientError: what is not a bug, and how much is sent', () => {
  it.each([
    new TypeError('Failed to fetch'),
    new TypeError('NetworkError when attempting to fetch resource.'),
    new TypeError('Load failed'),
    Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' }),
  ])('skips a dropped connection (%s)', (error) => {
    reportClientError(error, 'booking.form')
    expect(Sentry.captureException).not.toHaveBeenCalled()
  })

  it('still reports a TypeError that is a real bug', () => {
    reportClientError(
      new TypeError("Cannot read properties of undefined (reading 'x')"),
      'review.form',
    )
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
  })

  it('sends the same source and message once per page', () => {
    for (let i = 0; i < 4; i++) reportClientError(new Error('same bug'), 'review.form')
    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
  })

  it('sends at most 5 reports per page load', () => {
    for (let i = 0; i < 12; i++)
      reportClientError(new Error(`bug number ${'x'.repeat(i)}`), 'review.form')
    expect(Sentry.captureException).toHaveBeenCalledTimes(5)
  })

  it('redacts a phone number and a token-like string in the message', () => {
    const token = 'a'.repeat(40)
    reportClientError(new Error(`call +961 3 123 456 or token ${token}`), 'booking.form')
    const msg = (vi.mocked(Sentry.captureException).mock.calls[0]![0] as Error).message
    expect(msg).not.toContain('123 456')
    expect(msg).not.toContain(token)
  })
})
