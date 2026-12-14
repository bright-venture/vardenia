import { describe, expect, it, vi } from 'vitest'
import { LOCALES, type Locale } from '@vardenia/i18n'

vi.mock('./report', () => ({ reportError: vi.fn(async () => {}) }))

const { visitEmailContent, sendVisitEmail } = await import('./visit-email')
const { attendanceToken, visitPageUrl, reportPageUrl } = await import('./attendance')

const KINDS = ['recorded', 'auto', 'no-show'] as const

const args = {
  name: 'Rima',
  place: 'Bonsoir Zaza',
  when: new Date('2026-11-02T18:00:00Z'),
  amount: 42.5,
  reference: 'ABCD1234',
  reportUrl: 'https://vardenia.com/report/7.tok',
  cameUrl: 'https://vardenia.com/visit/7.tok?answer=came',
}

/** The words an English sentence is made of; none may appear in another language. */
const ENGLISH =
  /\b(the|your|you|did|booking|venue|something|wrong|earn|came|screen|owner|next|visit)\b/i

const POINTS = /point|punto|ponto|очк|балл|积分|अंक|पॉइंट|পয়েন্ট|پوائنٹ|نقاط|النقاط/i

describe('the visit emails', () => {
  for (const kind of KINDS) {
    it.each(LOCALES)(`${kind} is written in %s with its link and the place`, (locale) => {
      const mail = visitEmailContent(kind, { ...args, locale })
      expect(mail.subject).toContain('Bonsoir Zaza')
      expect(mail.text).toContain('ABCD1234')
      const url = kind === 'no-show' ? args.cameUrl : args.reportUrl
      expect(mail.html).toContain(url)
      expect(mail.text).toContain(url)
      // The other kind's link is not offered.
      const other = kind === 'no-show' ? args.reportUrl : args.cameUrl
      expect(mail.text).not.toContain(other)
    })

    it.each(LOCALES.filter((l) => l !== 'en'))(
      `${kind} does not leak English into %s`,
      (locale: Locale) => {
        const mail = visitEmailContent(kind, { ...args, locale })
        const prose = [mail.subject, mail.text]
          .join('\n')
          .replaceAll(/https?:\/\/\S+/g, '')
          .replaceAll(args.place, '')
          .replaceAll('Vardenia', '')
        expect(prose).not.toMatch(ENGLISH)
      },
    )
  }

  it.each(LOCALES)('recorded shows the amount and never mentions points (%s)', (locale) => {
    const mail = visitEmailContent('recorded', { ...args, locale })
    expect(mail.text).toContain('$42.50')
    expect(mail.subject + mail.text + mail.html).not.toMatch(POINTS)
  })

  it.each(LOCALES)('recorded carries the review invitation as a real link (%s)', (locale) => {
    const url = 'https://vardenia.com/directory/em-sherif#reviews'
    const mail = visitEmailContent('recorded', { ...args, locale, reviewUrl: url })
    expect(mail.text).toContain(url)
    expect(mail.html).toContain(`href="${url}"`)
    expect(visitEmailContent('auto', { ...args, locale, reviewUrl: url }).text).not.toContain(url)
  })

  it('recorded says the report is open for 24 hours', () => {
    expect(visitEmailContent('recorded', { ...args, locale: 'en' }).text).toContain('24 hours')
  })

  it.each(LOCALES)('auto tells the guest to scan next time to earn points (%s)', (locale) => {
    const mail = visitEmailContent('auto', { ...args, locale })
    expect(mail.text).toMatch(POINTS)
    expect(mail.text).toContain(args.reportUrl)
  })

  it('auto, in English, says the guest did not scan and the booking was completed', () => {
    const { text } = visitEmailContent('auto', { ...args, locale: 'en' })
    expect(text).toContain('did not scan')
    expect(text).toContain('was completed')
    expect(text).toContain("owner's screen")
  })

  it('no-show, in English, says the venue marked it not attended and offers "Confirm attendance"', () => {
    const { text } = visitEmailContent('no-show', { ...args, locale: 'en' })
    expect(text).toContain('not attended')
    expect(text).toContain('Confirm attendance')
  })

  it('leaves the amount out when there is none', () => {
    const mail = visitEmailContent('auto', { ...args, amount: undefined, locale: 'en' })
    expect(mail.text).not.toContain('$')
  })

  it('lays Arabic and Urdu out right to left', () => {
    expect(visitEmailContent('recorded', { ...args, locale: 'ar' }).html).toContain('dir="rtl"')
    expect(visitEmailContent('no-show', { ...args, locale: 'ur' }).html).toContain('dir="rtl"')
  })
})

describe('the links', () => {
  it('points the report link at /report/<token> and "I did come" at the visit page', () => {
    const token = attendanceToken(7)
    expect(reportPageUrl(token, 'en')).toMatch(/\/report\/7\.[\w-]+$/)
    expect(reportPageUrl(token, 'fr')).toMatch(/\/fr\/report\/7\./)
    expect(visitPageUrl(token, 'en', 'came')).toMatch(/\/visit\/7\.[\w-]+\?answer=came$/)
  })
})

describe('sendVisitEmail', () => {
  const booking = {
    id: 7,
    business: 10,
    customer: 5,
    reference: 'ABCD1234',
    start: '2026-10-20T17:00:00.000Z',
    locale: 'fr',
    amount: 30,
  }
  const make = () => {
    const sendEmail = vi.fn(async (_message: Record<string, string>) => {})
    const payload = {
      sendEmail,
      findByID: vi.fn(async ({ collection }: { collection: string }) =>
        collection === 'bookings'
          ? booking
          : collection === 'businesses'
            ? { name: 'Em Sherif', slug: 'em-sherif' }
            : { email: 'guest@mail.com', name: 'Sami' },
      ),
    }
    return { payload, sendEmail }
  }

  it('sends one email to the guest, in the booking language, with the report link', async () => {
    const { payload, sendEmail } = make()
    await sendVisitEmail(payload as never, 7, 'recorded')
    expect(sendEmail).toHaveBeenCalledTimes(1)
    const sent = sendEmail.mock.calls[0]![0]!
    expect(sent.to).toBe('guest@mail.com')
    expect(sent.subject).toContain('Em Sherif')
    expect(sent.text).toContain('/fr/report/7.')
    expect(sent.text).toContain('$30.00')
  })

  it('invites a review on the place page in a recorded email only', async () => {
    const { payload, sendEmail } = make()
    await sendVisitEmail(payload as never, 7, 'recorded')
    const sent = sendEmail.mock.calls[0]![0]!
    expect(sent.text).toContain('/fr/directory/em-sherif#reviews')
    expect(sent.html).toContain('href="http://localhost:3000/fr/directory/em-sherif#reviews"')
    for (const kind of ['auto', 'no-show'] as const) {
      const other = make()
      await sendVisitEmail(other.payload as never, 7, kind)
      expect(other.sendEmail.mock.calls[0]![0]!.text).not.toContain('#reviews')
    }
  })

  it('leaves the review line out when the listing has no slug', async () => {
    const { payload, sendEmail } = make()
    payload.findByID.mockImplementation((async ({ collection }: { collection: string }) =>
      collection === 'bookings'
        ? booking
        : collection === 'businesses'
          ? { name: 'Em Sherif' }
          : { email: 'guest@mail.com', name: 'Sami' }) as never)
    await sendVisitEmail(payload as never, 7, 'recorded')
    expect(sendEmail.mock.calls[0]![0]!.text).not.toContain('#reviews')
  })

  it('offers "I did come" on a no-show', async () => {
    const { payload, sendEmail } = make()
    await sendVisitEmail(payload as never, 7, 'no-show')
    const sent = sendEmail.mock.calls[0]![0]!
    expect(sent.text).toContain('/fr/visit/7.')
    expect(sent.text).toContain('answer=came')
  })

  it('never throws, even when the lookup or the send fails', async () => {
    const { payload } = make()
    payload.findByID.mockRejectedValueOnce(new Error('db down'))
    await expect(sendVisitEmail(payload as never, 7, 'auto')).resolves.toBeUndefined()
    const second = make()
    second.sendEmail.mockRejectedValueOnce(new Error('smtp down'))
    await expect(sendVisitEmail(second.payload as never, 7, 'auto')).resolves.toBeUndefined()
  })

  it('sends nothing to a guest with no email', async () => {
    const { payload, sendEmail } = make()
    payload.findByID.mockImplementation((async ({ collection }: { collection: string }) =>
      collection === 'bookings' ? booking : { name: 'x' }) as never)
    await sendVisitEmail(payload as never, 7, 'recorded')
    expect(sendEmail).not.toHaveBeenCalled()
  })
})
