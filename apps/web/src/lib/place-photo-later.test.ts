import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./report', () => ({ reportError: vi.fn(async () => {}) }))
vi.mock('./branches', async () => ({
  runInTransaction: (await import('./place-submission-fake')).runInFakeTransaction,
}))
vi.mock('./partner-lock', async () => ({
  advisoryLock: (await import('./place-submission-fake')).fakeAdvisoryLock,
  placeSubmissionLockKey: (id: number | string) => `lock-${id}`,
}))

import { fakePayload, type FakePayload } from './place-submission-fake'
import { hashSessionToken } from './place-submission'
import { paymentEmail, type PaymentEmailFacts } from './place-payment-email'
import {
  PHOTO_LINK_DAYS,
  openPhotoLink,
  photoLinkEmail,
  photosMissing,
  resendPhotoLink,
} from './place-photo-later'

/** "I'll add photos later" (4 December 2026). */

const NOW = new Date('2026-12-04T09:00:00.000Z')
const STAFF = { id: 3, collection: 'users', roles: ['staff'] }
const IN_14_DAYS = new Date(NOW.getTime() + 14 * 86_400_000).toISOString()

let f: FakePayload

function world(business: Record<string, unknown> = {}, sessions: Record<string, unknown>[] = []) {
  f = fakePayload({
    businesses: [
      {
        id: 5,
        name: 'Cafe Nour',
        logo: 41,
        heroImage: null,
        submission: {
          status: 'awaiting_downpayment',
          reference: 'VD-5',
          ownerName: 'Nour',
          ownerEmail: 'nour@example.com',
        },
        ...business,
      },
    ],
    'place-upload-sessions': sessions as never,
  })
}

const resend = (over: Record<string, unknown> = {}) =>
  resendPhotoLink({ payload: f.payload, user: STAFF, businessId: 5, now: NOW, ...over })

beforeEach(() => {
  process.env.NEXT_PUBLIC_SITE_URL = 'https://vardenia.com'
})

describe('photosMissing', () => {
  it.each([
    [{ logo: 1, heroImage: 2 }, false],
    [{ logo: { id: 1 }, heroImage: { id: 2 } }, false],
    [{ logo: 1, heroImage: null }, true],
    [{ logo: null, heroImage: 2 }, true],
    [{}, true],
  ])('%j -> %s', (business, missing) => {
    expect(photosMissing(business)).toBe(missing)
  })
})

describe('openPhotoLink', () => {
  it('opens a 14-day link that asks only for what is missing, and ends the earlier one', async () => {
    world({}, [
      { id: 1, tokenHash: 'old', purpose: 'later', business: 5, expiresAt: IN_14_DAYS },
      { id: 2, tokenHash: 'form', purpose: 'form', business: 5, expiresAt: IN_14_DAYS },
    ])
    const link = await openPhotoLink({
      payload: f.payload,
      businessId: 5,
      business: { logo: 41, heroImage: null },
      locale: 'ar',
      now: NOW,
    })
    expect(PHOTO_LINK_DAYS).toBe(14)
    expect(link.expiresAt).toBe(IN_14_DAYS)
    expect(link.url).toMatch(/^https:\/\/vardenia\.com\/ar\/magazine-places\/upload#t=.+&later=1$/)
    const rows = f.tables['place-upload-sessions']!
    expect(rows.find((s) => s.id === 1)!.closedAt).toBe(NOW.toISOString())
    // A form session is not a photo link: left alone.
    expect(rows.find((s) => s.id === 2)!.closedAt).toBeUndefined()
    const created = rows[2]!
    expect(created).toMatchObject({
      purpose: 'later',
      business: 5,
      logoReceived: true,
      heroReceived: false,
      expiresAt: IN_14_DAYS,
    })
    const token = decodeURIComponent(/#t=([^&]+)/.exec(link.url)![1]!)
    expect(created.tokenHash).toBe(hashSessionToken(token))
    expect(JSON.stringify(rows)).not.toContain(token)
  })
})

describe('resendPhotoLink (staff)', () => {
  it('emails a new link, ends the old one, and adds a history line with who', async () => {
    world({}, [
      { id: 1, tokenHash: 'old', purpose: 'later', business: 5, expiresAt: NOW.toISOString() },
    ])
    expect(await resend()).toEqual({ ok: true, expiresAt: IN_14_DAYS })
    expect(f.emails).toHaveLength(1)
    const email = f.emails[0]!
    expect(email.to).toBe('nour@example.com')
    expect(email.subject).toBe('Add the photos for Cafe Nour')
    expect(email.text).toContain('magazine-places/upload#t=')
    expect(email.text).toContain('It works until 18 December 2026.')
    expect(email.text).toContain('our team will call you')
    expect(f.tables['place-upload-sessions']![0]!.closedAt).toBe(NOW.toISOString())
    const history = (f.row('businesses').submission as { history: unknown[] }).history
    expect(history).toEqual([
      expect.objectContaining({ step: 'photo_link_sent', by: 3, note: 'Works for 14 days' }),
    ])
  })

  it.each([
    ['not staff', { user: { id: 9, collection: 'business-users' } }, 403],
    ['no business id', { businessId: 'x' }, 400],
  ])('refuses %s', async (_, over, status) => {
    world()
    expect(await resend(over)).toMatchObject({ ok: false, status })
    expect(f.emails).toHaveLength(0)
  })

  it.each([
    ['the form is not sent yet', { submission: { status: 'incomplete', ownerEmail: 'a@b.c' } }],
    ['the form is closed', { submission: { status: 'rejected', ownerEmail: 'a@b.c' } }],
    ['the listing is published', { submission: { status: 'approved', ownerEmail: 'a@b.c' } }],
    ['both photos are in', { heroImage: 42 }],
    ['there is no owner email', { submission: { status: 'pending' } }],
  ])('refuses when %s, and sends nothing', async (_, business) => {
    world(business)
    expect(await resend()).toMatchObject({ ok: false, status: 409, code: 'wrong-state' })
    expect(f.emails).toHaveLength(0)
    expect(f.tables['place-upload-sessions']).toHaveLength(0)
  })

  it('fails inside the transaction when the email cannot be sent: no history line, an error to retry', async () => {
    // The fake database does not roll back; Postgres does, so the old link
    // keeps working there. What this code decides: it throws before the
    // history line, and staff see an error to try again.
    world()
    f.failSend.value = true
    expect(await resend()).toMatchObject({ ok: false, status: 500, code: 'error' })
    expect((f.row('businesses').submission as { history?: unknown[] }).history ?? []).toEqual([])
  })
})

describe('the emails', () => {
  const facts = {
    ownerName: 'Nour',
    businessName: 'Cafe Nour',
    reference: 'VD-5',
    url: 'https://vardenia.com/en/magazine-places/upload#t=abc&later=1',
    expiresAt: IN_14_DAYS,
    origin: 'https://vardenia.com',
  }

  it('the resend email, in English and Arabic', () => {
    const en = photoLinkEmail({ ...facts, locale: 'en' })
    expect(en.text).toContain('We still need the logo and main photo of Cafe Nour')
    expect(en.html).toContain(
      'href="https://vardenia.com/en/magazine-places/upload#t=abc&amp;later=1"',
    )
    const ar = photoLinkEmail({ ...facts, locale: 'ar' })
    expect(ar.subject).toBe('أضف صور Cafe Nour')
    expect(ar.text).toContain('يعمل الرابط حتى')
  })

  const e1 = (photoLink: PaymentEmailFacts['photoLink']) =>
    paymentEmail('E1', {
      locale: 'en',
      ownerName: 'Nour',
      businessName: 'Cafe Nour',
      reference: 'VD-5',
      pageNumber: 3,
      price: 1000,
      downpaymentAmount: 500,
      received: 0,
      refunded: 0,
      stillToPay: 1000,
      currency: 'USD',
      downpaymentDueAt: IN_14_DAYS,
      balanceDueAt: null,
      balanceDeadlineDays: 14,
      origin: 'https://vardenia.com',
      photoLink,
    })

  it('E1 carries the link and the note when a photo is missing, and nothing otherwise', () => {
    const withLink = e1({ url: facts.url, expiresAt: IN_14_DAYS })
    expect(withLink.text).toContain('Add your logo and main photo from your phone')
    expect(withLink.text).toContain('we can send you a new link, or our team will call you')
    expect(withLink.html).toContain('Add your photos')
    const without = e1(null)
    expect(without.text).not.toContain('Add your logo and main photo')
    expect(without.html).not.toContain('Add your photos')
  })
})
