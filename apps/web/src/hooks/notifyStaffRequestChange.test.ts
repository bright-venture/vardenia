import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/report', () => ({ reportError: vi.fn(async () => {}) }))
// The guest's email reads the real English messages, so the test sees what
// the guest would.
vi.mock('next-intl/server', async () => {
  const { getMessages } = await import('@vardenia/i18n/messages')
  return {
    getTranslations: async ({ locale, namespace }: { locale: string; namespace: string }) => {
      const messages = (
        getMessages(locale as 'en') as unknown as Record<string, Record<string, string>>
      )[namespace]!
      return (key: string, values?: Record<string, string>) =>
        Object.entries(values ?? {}).reduce(
          (text, [name, value]) => text.replace(`{${name}}`, value),
          messages[key] ?? key,
        )
    },
  }
})

const { notifyStaffRequestChange } = await import('./notifyStaffRequestChange')
const { reportError } = await import('../lib/report')

/**
 * D1 and D2 of docs/EVENT-STAFF-PRD.md (10 December 2026): the guest hears when
 * the team confirms or declines; the team hears when the guest cancels.
 */

const base = {
  id: 4,
  reference: 'ES-1234',
  role: 'waiters',
  name: 'Rana',
  email: 'rana@example.com',
  eventDate: '2026-12-20',
  startTime: '19:00',
  venue: 'Jounieh',
  locale: 'en',
}

const setup = (sendFails = false) => {
  const sendEmail = vi.fn(async (_message: { to: unknown; subject: string; text: string }) => {
    if (sendFails) throw new Error('provider down')
  })
  const find = vi.fn(async () => ({ docs: [{ email: 'team@vardenia.test' }] }))
  const run = (from: string, to: string, operation = 'update') =>
    notifyStaffRequestChange({
      doc: { ...base, status: to },
      previousDoc: { ...base, status: from },
      operation,
      req: { payload: { find, sendEmail } },
    } as never)
  return { sendEmail, find, run }
}

beforeEach(() => vi.mocked(reportError).mockClear())

describe('emails when an Event Staff request changes status', () => {
  it('tells the guest, in their words, when the team confirms', async () => {
    const { sendEmail, run } = setup()
    await run('contacted', 'confirmed')
    expect(sendEmail).toHaveBeenCalledTimes(1)
    const message = sendEmail.mock.calls[0]![0]
    expect(message.to).toBe('rana@example.com')
    expect(message.subject).toBe('Your event staffing request is confirmed')
    expect(message.text).toContain('ES-1234')
    expect(message.text).toContain('2026-12-20 19:00')
  })

  it('tells the guest when the team declines', async () => {
    const { sendEmail, run } = setup()
    await run('new', 'declined')
    expect(sendEmail.mock.calls[0]![0].subject).toBe('An update on your event staffing request')
  })

  it('tells the team, not the guest, when the guest cancels', async () => {
    const { sendEmail, find, run } = setup()
    await run('new', 'cancelled')
    expect(find).toHaveBeenCalled()
    const message = sendEmail.mock.calls[0]![0]
    expect(message.to).toEqual(['team@vardenia.test'])
    expect(message.subject).toContain('cancelled by the guest')
  })

  it.each([
    ['new', 'contacted'],
    ['confirmed', 'confirmed'],
  ])('sends nothing for %s to %s', async (from, to) => {
    const { sendEmail, run } = setup()
    await run(from, to)
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('sends nothing when a request is created', async () => {
    const { sendEmail, run } = setup()
    await run('new', 'confirmed', 'create')
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('reports a failed send and still keeps the change', async () => {
    const { run } = setup(true)
    await expect(run('new', 'confirmed')).resolves.toMatchObject({ status: 'confirmed' })
    expect(reportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ source: 'staff-request.status-email' }),
    )
  })
})
