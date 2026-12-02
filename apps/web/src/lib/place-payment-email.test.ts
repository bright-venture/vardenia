import { describe, expect, it } from 'vitest'

import {
  emailDate,
  emailDueTime,
  paymentEmail,
  unpaidTeamEmail,
  whatsappLink,
  withinDays,
  type PaymentEmailFacts,
} from './place-payment-email'
import { emailAssetOrigin } from './magazine-email'
import { PAYMENT_EVENTS } from './place-payment-notify'

const BASE: PaymentEmailFacts = {
  locale: 'en',
  ownerName: 'Sami',
  businessName: 'Cafe Cedar',
  reference: 'VD-42',
  pageNumber: 17,
  price: 1000,
  downpaymentAmount: 500,
  received: 0,
  refunded: 0,
  stillToPay: 1000,
  currency: 'USD',
  downpaymentDueAt: '2026-12-01T12:00:00.000Z',
  balanceDueAt: '2026-12-24T12:00:00.000Z',
  balanceDeadlineDays: 30,
  contractEndsAt: '2027-11-24T12:00:00.000Z',
  whishNumber: '+96179300350',
  origin: 'https://vardenia.example',
  businessId: 42,
}

const AFTER_DOWN = { received: 500, stillToPay: 500 }
const OWNER_PHONE = '03123456'
const OWNER_EMAIL = 'sami@example.com'

const both = (event: (typeof PAYMENT_EVENTS)[number], over: Partial<PaymentEmailFacts> = {}) => ({
  en: paymentEmail(event, { ...BASE, ...over, locale: 'en' }),
  ar: paymentEmail(event, { ...BASE, ...over, locale: 'ar' }),
})

describe('every payment email', () => {
  it.each(PAYMENT_EVENTS)('%s carries the reference and page number, in en and ar', (event) => {
    const { en, ar } = both(event, AFTER_DOWN)
    for (const mail of [en, ar]) {
      expect(mail.html).toContain('/brand/tourism-magazine-wordmark.png')
      expect(mail.html).toContain('VD-42')
      expect(mail.text).toContain('VD-42')
      expect(mail.html).toContain('17')
      expect(mail.subject).not.toMatch(/[\r\n]/)
      // Never the owner's own contact details.
      expect(mail.html).not.toContain(OWNER_PHONE)
      expect(mail.html).not.toContain(OWNER_EMAIL)
    }
    expect(en.html).toContain('dir="ltr"')
    expect(en.html).toContain('lang="en"')
    expect(ar.html).toContain('dir="rtl"')
    expect(ar.html).toContain('lang="ar"')
    expect(ar.subject).not.toBe(en.subject)
  })

  it('escapes the business name and owner name', () => {
    const evil = '<script>alert(1)</script>'
    for (const event of PAYMENT_EVENTS) {
      for (const locale of ['en', 'ar'] as const) {
        const mail = paymentEmail(event, {
          ...BASE,
          locale,
          businessName: evil,
          ownerName: evil,
          sharedReason: evil,
        })
        expect(mail.html).not.toMatch(/<script/i)
        expect(mail.html).toContain('&lt;script&gt;')
      }
    }
  })

  it('any other language falls back to English copy (the caller passes en)', () => {
    expect(paymentEmail('E1', BASE).subject).toBe('Pay the downpayment for Cafe Cedar')
  })
})

describe('paying Vardenia in cash at the office', () => {
  const cash = (event: Parameters<typeof both>[0]) => both(event, { paysBy: 'cash' })

  it('E1 asks for the downpayment in cash at the office first, Whish only as the fallback', () => {
    const { en, ar } = cash('E1')
    expect(en.html).toContain('>Dear Sami,</p>')
    expect(en.text).toContain('\nDear Sami,\n')
    expect(en.text).toContain('Downpayment: $500')
    expect(en.text).toContain('Pay by: 1 December 2026, 2:00 pm Beirut time')
    expect(en.text).toContain('Pay in cash at our office.')
    expect(en.text).toContain('Bring your reference VD-42 with you.')
    expect(en.text).toContain('we return your downpayment in cash at our office.')
    expect(en.text).toContain('Please let us know on WhatsApp when you plan to visit our office.')
    // Cash comes first; Whish is offered once, for an owner who cannot come.
    expect(en.text.indexOf('Pay in cash at our office.')).toBeLessThan(en.text.indexOf('Whish'))
    expect(en.text).toContain(
      "Can't come to the office? You can also pay by Whish to +96179300350; write your reference VD-42 in the Whish note.",
    )
    expect(ar.text).toContain('نقدًا في مكتبنا')
    expect(ar.text).toContain('لا تستطيع المجيء إلى المكتب؟')
  })

  it('E1 by Whish also offers cash at the office', () => {
    const { en, ar } = both('E1')
    expect(en.text).toContain(
      'Prefer cash? You can also pay at our office; bring your reference VD-42 with you.',
    )
    expect(ar.text).toContain('تفضّل الدفع نقداً؟')
  })

  it('the reminder asks for cash first and offers Whish; the refund names cash', () => {
    const reminder = cash('E1c')
    expect(reminder.en.text).toContain('in cash at our office')
    expect(reminder.en.text).toContain(
      "Can't come to the office? You can also pay by Whish to +96179300350; write your reference VD-42 in the Whish note.",
    )
    const refund = cash('E5')
    expect(refund.en.text).toContain('in cash at our office')
    expect(refund.en.text).not.toMatch(/Whish/)
    expect(refund.ar.text).toContain('نقدًا في مكتبنا')
  })

  // One downpayment, one method: a refund goes back the way it came in,
  // whatever the owner chose on the form (2 December 2026).
  it('returns the downpayment the way it was recorded, not the way it was chosen', () => {
    const cashChosenPaidByWhish = both('E5', { paysBy: 'cash', refundBy: 'whish' })
    expect(cashChosenPaidByWhish.en.text).toContain('by Whish to the number you paid from')
    expect(cashChosenPaidByWhish.en.text).not.toContain('in cash at our office')
    const whishChosenPaidInCash = both('E11', {
      paysBy: 'whish',
      refundBy: 'cash',
      received: 500,
      refunded: 500,
    })
    expect(whishChosenPaidInCash.en.text).toContain(
      'We have returned $500 for Cafe Cedar in cash at our office.',
    )
    expect(whishChosenPaidInCash.ar.text).toContain('نقدًا في مكتبنا')
  })

  it('offers the rest by Whish or in cash, whatever the downpayment was', () => {
    for (const paysBy of ['cash', 'whish', null] as const) {
      for (const event of ['E3', 'E4'] as const) {
        const { en, ar } = both(event, { paysBy })
        expect(en.text, `${event} ${paysBy}`).toContain(
          'by Whish to +96179300350 or in cash at our office',
        )
        expect(ar.text, `${event} ${paysBy}`).toContain(
          'عبر Whish إلى الرقم \u2066+96179300350\u2069 أو نقدًا في مكتبنا',
        )
      }
    }
    expect(both('E3').en.text).toContain(
      'Write your reference VD-42 in the Whish note, or bring it with you.',
    )
  })

  it('tells a cash payer the kiosk payment needs nothing more', () => {
    expect(cash('E1').en.text).toContain('Paid at the kiosk? We’ll review your submission.')
    expect(cash('E1').ar.text).toContain('دفعت الدفعة الأولى في الكشك؟')
    expect(both('E1').en.text).not.toContain('kiosk')
  })

  it('keeps the company number and the visit button in the cash email', () => {
    const { en } = cash('E1')
    expect(en.html).toContain('+96179300350')
    expect(en.html).toContain('Plan your visit on WhatsApp')
  })

  it('reads an owner with no choice (older rows) as Whish, as before', () => {
    const { en } = both('E1', { paysBy: null })
    expect(en.text).toContain('by Whish to +96179300350')
  })
})

describe('the WhatsApp word in the sentences is a real link', () => {
  const chat = (html: string) =>
    html.match(/<a href="(https:\/\/wa\.me\/[^"]+)"[^>]*>(WhatsApp|واتساب)<\/a>/)

  it.each(['E1', 'E1c', 'E3', 'E4'] as const)(
    '%s links "WhatsApp" in the sentence, in English and Arabic',
    (event) => {
      const { en, ar } = both(event)
      const enLink = chat(en.html)
      expect(enLink?.[1]).toContain('https://wa.me/96179300350?text=')
      expect(chat(ar.html)?.[2]).toBe('واتساب')
      // The plain text keeps the sentence whole and gives the address after it.
      expect(en.text).toMatch(/tell us on WhatsApp[^\n]*https:\/\/wa\.me\/96179300350/i)
    },
  )

  it('links the office visit instruction for a cash payer', () => {
    const { en } = both('E1', { paysBy: 'cash' })
    const link = chat(en.html)
    expect(link).not.toBeNull()
    expect(new URL(link![1]!).searchParams.get('text')).toContain('My proposed date and time: ')
  })

  it('keeps a dedicated WhatsApp button as well', () => {
    const { en } = both('E1')
    expect(en.html.match(/https:\/\/wa\.me\//g)?.length).toBeGreaterThanOrEqual(2)
  })

  it('prefills the same remaining-balance message in both links after acceptance', () => {
    const { en, ar } = both('E3', AFTER_DOWN)
    for (const [mail, message] of [
      [en, 'I paid the remaining balance for Cafe Cedar (reference VD-42) via Whish.'],
      [ar, 'دفعت المبلغ المتبقي الخاص بـ Cafe Cedar (المرجع: VD-42) عبر Whish.'],
    ] as const) {
      const links = [...mail.html.matchAll(/href="(https:\/\/wa\.me\/[^"\s]+)"/g)].map(
        (match) => match[1]!,
      )
      expect(links).toHaveLength(2)
      expect(links[0]).toBe(links[1])
      expect(new URL(links[0]!).searchParams.get('text')).toContain(message)
    }
  })
})

describe('E9: deadline extended', () => {
  it('gives the new downpayment date, says it replaces the old one, and how to pay', () => {
    const { en, ar } = both('E9', {
      downpaymentDueAt: '2026-12-10T10:00:00.000Z',
      balanceDueAt: null,
    })
    expect(en.subject).toBe('New deadline for Cafe Cedar: 10 December 2026, 12:00 pm')
    expect(en.text).toContain('extended the deadline to pay the downpayment of $500')
    expect(en.text).toContain('The new date is 10 December 2026, 12:00 pm.')
    expect(en.text).toContain('This date replaces the one in our earlier emails.')
    expect(en.text).toContain('by Whish to +96179300350')
    expect(ar.text).toContain('مدّدنا مهلة دفع الدفعة الأولى')
    expect(ar.text).toContain('يحلّ محلّ الموعد')
  })

  it('for the rest, gives its new date and offers Whish or cash', () => {
    const { en } = both('E9', { ...AFTER_DOWN, balanceDueAt: '2027-02-05T10:00:00.000Z' })
    expect(en.text).toContain('the rest of the price')
    expect(en.text).toContain('The new date is 5 February 2027.')
    expect(en.text).toContain('by Whish to +96179300350 or in cash at our office')
  })

  it('follows a cash downpayment', () => {
    const { en } = both('E9', {
      paysBy: 'cash',
      downpaymentDueAt: '2026-12-10T10:00:00.000Z',
      balanceDueAt: null,
    })
    expect(en.text).toContain('Pay it in cash at our office by 10 December 2026, 12:00 pm.')
    expect(en.text).toContain(
      "Can't come to the office? You can also pay by Whish to +96179300350; write your reference VD-42 in the Whish note.",
    )
  })
})

describe('E10: fully paid', () => {
  it('thanks the owner, shows nothing left to pay, and says publishing comes next', () => {
    const { en, ar } = both('E10', { received: 1000, stillToPay: 0, balanceDueAt: null })
    expect(en.subject).toBe('Payment received: Cafe Cedar is fully paid')
    expect(en.text).toContain('We received the rest of the price for Cafe Cedar.')
    expect(en.text).toContain('Your place is fully paid ($1000 in total).')
    expect(en.text).toContain('another email as soon as it is published')
    expect(en.html).toContain('$0')
    expect(en.text).not.toMatch(/Whish|wa\.me/)
    expect(ar.subject).toContain('مدفوع بالكامل')
    expect(ar.text).toContain('استلمنا المبلغ المتبقي')
  })
})

describe('E1: submitted, pay the downpayment', () => {
  it('puts the amount, Beirut deadline and WhatsApp action before the reservation details', () => {
    const { en, ar } = both('E1', { downpaymentDueAt: '2026-12-08T18:00:00.000Z' })
    expect(en.html).toMatch(
      /Downpayment.*?\$500.*?8 December 2026.*?8:00 pm Beirut time.*?Report a payment on WhatsApp.*?Reservation details/s,
    )
    expect(ar.html).toMatch(
      /الدفعة الأولى.*?\$500.*?8:00 م بتوقيت بيروت.*?أبلغنا عن دفعتك عبر واتساب.*?تفاصيل الحجز/s,
    )
  })

  it('avoids displaying an empty deadline for older reservations', () => {
    const { en, ar } = both('E1', { downpaymentDueAt: null })
    expect(en.text).not.toMatch(/Pay by:|the deadline|Invalid Date/)
    expect(ar.html).not.toMatch(/آخر موعد للدفع|Invalid Date/)
    expect(en.text).toContain('Downpayment: $500')
  })

  it('asks for the downpayment by Whish to the company number, with the deadline', () => {
    const { en, ar } = both('E1')
    expect(en.html).toContain('$500')
    expect(en.html).toContain('$1000')
    expect(en.html).toContain('+96179300350')
    expect(en.html).toContain('1 December 2026')
    expect(en.html).toContain('Page number 17 is reserved for you.')
    expect(en.text).toContain('the rest ($500) within 1 month (30 days) of acceptance')
    // The first version's promise is gone: the downpayment comes first now.
    expect(en.html).not.toMatch(/pay only if we accept/i)
    expect(ar.html).toContain('$500')
    expect(ar.html).toContain('+96179300350')
    expect(ar.html).toContain('الدفعة الأولى')
    expect(ar.html).toContain('2026')
  })

  it.each([
    [
      'en',
      'cash',
      'Dear Vardenia Team,\n\nI would like to visit your office to pay the downpayment for Cafe & Cedar (reference VD-42).\n\nMy proposed date and time: ',
    ],
    [
      'en',
      'whish',
      'Dear Vardenia Team,\n\nI paid the downpayment for Cafe & Cedar (reference VD-42) via Whish.\n\nWhish sender phone number: ',
    ],
    [
      'ar',
      'cash',
      'فريق فارديينيا المحترم،\n\nأرغب في زيارة مكتبكم لدفع الدفعة الأولى الخاصة بـ Cafe & Cedar (المرجع: VD-42).\n\nالتاريخ والوقت المقترحان: ',
    ],
    [
      'ar',
      'whish',
      'فريق فارديينيا المحترم،\n\nدفعت الدفعة الأولى الخاصة بـ Cafe & Cedar (المرجع: VD-42) عبر Whish.\n\nرقم الهاتف الذي دفعت منه: ',
    ],
  ] as const)(
    'prefills the same %s %s message in the inline link and button',
    (locale, paysBy, message) => {
      const mail = paymentEmail('E1', { ...BASE, locale, paysBy, businessName: 'Cafe & Cedar' })
      const links = [...mail.html.matchAll(/href="(https:\/\/wa\.me\/[^"\s]+)"/g)].map(
        (match) => match[1]!,
      )
      expect(links).toHaveLength(2)
      expect(links[0]).toBe(links[1])
      for (const link of links) {
        const url = new URL(link)
        expect(url.pathname).toBe('/96179300350')
        expect([...url.searchParams]).toEqual([['text', message]])
        expect(mail.text).toContain(link)
      }
    },
  )
})

describe('the WhatsApp link', () => {
  it('goes to the company digits with the business, reference and a sender-number prompt', () => {
    const link = whatsappLink({
      number: '+961 79 300-350',
      businessName: 'Cafe & Cedar',
      reference: 'VD-42',
      locale: 'en',
    })
    const url = new URL(link)
    expect(`${url.origin}${url.pathname}`).toBe('https://wa.me/96179300350')
    expect([...url.searchParams.keys()]).toEqual(['text'])
    expect(url.searchParams.get('text')).toContain(
      'downpayment for Cafe & Cedar (reference VD-42) via Whish.\n\nWhish sender phone number: ',
    )
    // Encoded: the ampersand does not start a new parameter.
    expect(link).toContain('Cafe%20%26%20Cedar')
  })

  it('in Arabic, says it in Arabic', () => {
    const url = new URL(
      whatsappLink({
        number: '+96179300350',
        businessName: 'X',
        reference: 'VD-1',
        locale: 'ar',
      }),
    )
    expect(url.searchParams.get('text')).toContain(
      'الدفعة الأولى الخاصة بـ X (المرجع: VD-1) عبر Whish.\n\nرقم الهاتف الذي دفعت منه: ',
    )
  })

  it('reads a number written with 00 instead of +', () => {
    const url = new URL(
      whatsappLink({
        number: '00961 79 338 358',
        businessName: 'X',
        reference: 'VD-1',
        locale: 'en',
      }),
    )
    expect(url.pathname).toBe('/96179338358')
  })

  /**
   * 1 December 2026: the emails' WhatsApp links go to the site's WhatsApp
   * number (NEXT_PUBLIC_WHATSAPP_NUMBER), and only the Whish lines use the
   * Settings Whish number.
   */
  it("opens the site's WhatsApp number, while Whish lines keep the Whish number", () => {
    const facts = { ...BASE, whatsappNumber: '+961 79 338 358' }
    for (const event of ['E1', 'E3', 'E4', 'E9'] as const) {
      const mail = paymentEmail(event, event === 'E1' ? facts : { ...facts, ...AFTER_DOWN })
      const links = mail.text.match(/https:\/\/wa\.me\/\d+/g) ?? []
      expect([event, links.length > 0]).toEqual([event, true])
      for (const l of links) expect(l).toBe('https://wa.me/96179338358')
      expect(mail.text).toContain('Whish to +96179300350')
      expect(mail.text).not.toContain('Whish to +961 79 338 358')
    }
  })

  it('cash: the number row is the WhatsApp number; the Whish number only in the fallback line', () => {
    const mail = paymentEmail('E1', { ...BASE, paysBy: 'cash', whatsappNumber: '+96179338358' })
    expect(mail.html).toContain('+96179338358')
    expect(mail.text.split('+96179300350')).toHaveLength(2)
    expect(mail.text).toContain(
      "Can't come to the office? You can also pay by Whish to +96179300350",
    )
  })

  it('falls back to the Whish number when no WhatsApp number is set', () => {
    for (const whatsappNumber of [undefined, null, '', '   ']) {
      const mail = paymentEmail('E1', { ...BASE, whatsappNumber })
      expect(mail.text).toContain('https://wa.me/96179300350')
    }
  })

  it('never carries the owner phone or email', () => {
    for (const event of PAYMENT_EVENTS) {
      const mail = paymentEmail(event, BASE)
      const links = mail.text.match(/https:\/\/wa\.me\/\S+/g) ?? []
      for (const l of links) {
        expect(decodeURIComponent(l)).not.toContain(OWNER_PHONE)
        expect(decodeURIComponent(l)).not.toContain(OWNER_EMAIL)
        expect(decodeURIComponent(l)).not.toContain('Sami')
      }
    }
  })

  it('is in every email asking for money, and in no other', () => {
    for (const event of PAYMENT_EVENTS) {
      const has = paymentEmail(event, BASE).text.includes('https://wa.me/96179300350?text=')
      expect([event, has]).toEqual([event, ['E1', 'E1c', 'E3', 'E4', 'E9'].includes(event)])
    }
  })
})

describe('E1c: downpayment reminder', () => {
  it('reminds of the amount, the number and the deadline', () => {
    const { en, ar } = both('E1c')
    expect(en.subject).toBe('Reminder: the downpayment for Cafe Cedar')
    expect(en.html).toContain('$500')
    expect(en.html).toContain('+96179300350')
    expect(en.html).toContain('1 December 2026')
    expect(ar.subject).toContain('تذكير')
    expect(ar.html).toContain('$500')
  })
})

describe('E2: downpayment received', () => {
  it('says what was received and that the review starts', () => {
    const { en, ar } = both('E2', AFTER_DOWN)
    expect(en.html).toContain('We received your downpayment of $500 for Cafe Cedar')
    expect(en.html).toMatch(/reviewing your business/)
    expect(ar.html).toContain('وصلتنا دفعتك الأولى وقدرها \u2066$500\u2069')
    // No payment is asked for here.
    expect(en.html).not.toContain('+96179300350')
  })
})

describe('E3: accepted, pay the rest', () => {
  it('asks for price - received, by Whish, within the Settings days, with the date', () => {
    const { en, ar } = both('E3', { received: 400, stillToPay: 600 })
    expect(en.html).toContain(
      'Pay the rest, $600, by Whish to +96179300350 or in cash at our office within 1 month (30 days)',
    )
    expect(en.html).toContain('24 December 2026')
    expect(en.text).toContain('https://wa.me/96179300350?text=')
    expect(ar.html).toContain('$600')
    expect(ar.html).toContain('+96179300350')
    expect(ar.text).toContain('https://wa.me/96179300350?text=')
  })
})

describe('E4: reminder of the rest', () => {
  it('reminds of what is still to pay and when', () => {
    const { en, ar } = both('E4', AFTER_DOWN)
    expect(en.subject).toBe('Reminder: the rest for Cafe Cedar is due on 24 December 2026')
    expect(en.html).toContain('$500')
    expect(en.html).toContain('+96179300350')
    expect(ar.html).toContain('$500')
  })
})

describe('E5: not accepted, refund coming', () => {
  it('says the downpayment goes back by Whish to the number paid from', () => {
    const { en, ar } = both('E5', AFTER_DOWN)
    expect(en.html).toContain('We will return your $500 by Whish to the number you paid from.')
    expect(en.html).toContain('17 (released)')
    expect(ar.html).toContain('سنعيد إليك \u2066$500\u2069 عبر Whish إلى الرقم الذي دفعت منه')
  })

  it('counts what was already sent back, and shows the reason only when shared', () => {
    const partial = paymentEmail('E5', { ...BASE, received: 500, refunded: 200 })
    expect(partial.html).toContain('$300')
    expect(paymentEmail('E5', { ...BASE, ...AFTER_DOWN }).html).not.toContain('The reason')
    expect(paymentEmail('E5', { ...BASE, sharedReason: 'Closed in winter' }).html).toContain(
      'The reason: Closed in winter',
    )
  })
})

describe('E6: did not pay the rest', () => {
  it('owner: the deadline is over, submit a new form', () => {
    const { en, ar } = both('E6', { ...AFTER_DOWN, now: '2026-12-24T12:15:00.000Z' })
    expect(en.html).toContain('24 December 2026')
    expect(en.html).toMatch(/please submit a new form/)
    expect(en.html).toContain('https://vardenia.example/magazine-places')
    expect(ar.html).toContain('https://vardenia.example/ar/magazine-places')
    expect(ar.html).toContain('نموذج جديد')
  })

  it('rejected by staff before the deadline: no "the deadline was" for a future date', () => {
    const early = { ...AFTER_DOWN, now: '2026-12-10T12:00:00.000Z' }
    const { en, ar } = both('E6', early)
    expect(en.html).not.toContain('24 December 2026')
    expect(en.html).toContain('We did not receive the rest of the price for Cafe Cedar.')
    expect(en.html).toContain('Your application has ended')
    expect(ar.html).toContain('لم يصلنا المبلغ المتبقي')
    expect(unpaidTeamEmail({ ...BASE, ...early }).html).toContain('before the deadline')
    // At the deadline exactly, the job's wording.
    const late = both('E6', { ...AFTER_DOWN, now: '2026-12-24T12:00:00.000Z' })
    expect(late.en.html).toContain('was 24 December 2026')
  })

  it('team: English, with the admin link and the amounts', () => {
    const team = unpaidTeamEmail({ ...BASE, ...AFTER_DOWN })
    expect(team.subject).toBe('Did not pay the rest: Cafe Cedar')
    expect(team.html).toContain('https://vardenia.example/admin/collections/businesses/42')
    expect(team.html).toContain('$500')
    expect(team.html).toContain('VD-42')
  })
})

describe('E7: lapsed', () => {
  it('says the downpayment time is over, the number released, submit a new form', () => {
    const { en, ar } = both('E7')
    expect(en.subject).toBe('The time to pay the downpayment is over')
    expect(en.html).toContain('17 (released)')
    expect(en.html).toContain('1 December 2026')
    expect(en.html).toMatch(/submit a new form/)
    expect(ar.html).toContain('تم تحرير رقم الصفحة')
  })
})

describe('E8: published', () => {
  it('congratulates, says until when, and sends no password link of its own', () => {
    const { en, ar } = both('E8', { received: 1000, stillToPay: 0 })
    expect(en.html).toContain('Congratulations')
    expect(en.html).toContain('24 November 2027')
    expect(en.html).not.toMatch(/reset|set-password|token=/i)
    expect(en.html.match(/href="[^"]+"/g)).toEqual(['href="mailto:contact@vardenia.com"'])
    expect(ar.html).toContain('مبروك')
  })
})

describe('emailDueTime', () => {
  it('gives the date and the time in Beirut, since the deadline can be hours away', () => {
    expect(emailDueTime('2026-12-01T19:30:00.000Z', 'en')).toBe('1 December 2026, 9:30 pm')
    expect(emailDueTime(null, 'en')).toBe('')
  })
})

describe('emailDate', () => {
  it('reads the day in Beirut', () => {
    // 23:30 UTC on the 30th is already the 1st in Beirut.
    expect(emailDate('2026-11-30T23:30:00.000Z', 'en')).toBe('1 December 2026')
    expect(emailDate(null, 'en')).toBe('')
    expect(emailDate('nonsense', 'ar')).toBe('')
  })
})

describe('withinDays: the Settings days in words', () => {
  it.each([
    [1, 'within 1 day', 'خلال يوم واحد'],
    [2, 'within 2 days', 'خلال يومين'],
    [7, 'within 7 days', 'خلال 7 أيام'],
    [30, 'within 1 month (30 days)', 'خلال شهر واحد (30 يومًا)'],
    [45, 'within 45 days', 'خلال 45 يومًا'],
    [60, 'within 2 months (60 days)', 'خلال شهرين (60 يومًا)'],
  ])('%i days', (days, en, ar) => {
    expect(withinDays(days, 'en')).toBe(en)
    expect(withinDays(days, 'ar')).toBe(ar)
  })

  it('E1 and E3 follow the days of the submission, not a fixed month', () => {
    const facts = { ...BASE, ...AFTER_DOWN, balanceDeadlineDays: 45 }
    for (const event of ['E1', 'E3'] as const) {
      const en = paymentEmail(event, facts)
      expect(en.text, event).toContain('within 45 days')
      expect(en.text, event).not.toMatch(/one month|1 month/)
      expect(paymentEmail(event, { ...facts, locale: 'ar' }).text, event).toContain('خلال 45 يومًا')
    }
  })

  it('E3paid: accepted and already fully paid, nothing more to pay, no Whish request', () => {
    const facts = { ...BASE, received: 1000, stillToPay: 0 }
    const en = paymentEmail('E3paid', facts)
    expect(en.subject).toBe('Cafe Cedar is accepted')
    expect(en.text).toContain('nothing more to pay')
    expect(en.text).not.toContain('+96179300350')
    expect(paymentEmail('E3paid', { ...facts, locale: 'ar' }).text).toContain('لا يتبقى عليك شيء')
  })
})

describe('the layout line (E1, E3, E8)', () => {
  const withLayout = { ...BASE, layout: 'Full page', issue: 'Summer 2027' }

  it.each(['E1', 'E3', 'E8'] as const)('%s carries it in English and Arabic', (event) => {
    const en = paymentEmail(event, withLayout)
    expect(en.text).toContain('Layout: Full page · Issue: Summer 2027 · No. 17')
    const ar = paymentEmail(event, { ...withLayout, locale: 'ar' })
    expect(ar.text).toContain('التصميم: Full page · العدد: Summer 2027 · رقم 17')
  })

  it.each(['E1', 'E3', 'E8'] as const)('%s has no such line for a legacy listing', (event) => {
    expect(paymentEmail(event, BASE).text).not.toContain('Layout:')
    expect(paymentEmail(event, { ...BASE, locale: 'ar' }).text).not.toContain('التصميم:')
  })

  it.each(['E1', 'E3', 'E8'] as const)(
    '%s carries the page the slot sits on (PRD v7 §6)',
    (event) => {
      const facts = { ...withLayout, page: 'Page 62, position 3' }
      expect(paymentEmail(event, facts).text).toContain(
        'Layout: Full page · Issue: Summer 2027 · Page 62, position 3 · No. 17',
      )
      expect(paymentEmail(event, { ...facts, locale: 'ar' }).text).toContain(
        'التصميم: Full page · العدد: Summer 2027 · الصفحة 62، الموقع 3 · رقم 17',
      )
      const spread = { ...withLayout, page: 'Pages 62-63', locale: 'ar' as const }
      expect(paymentEmail(event, spread).text).toContain('الصفحتان 62-63')
      expect(paymentEmail(event, { ...withLayout, page: 'Page 12', locale: 'ar' }).text).toContain(
        'الصفحة 12 · رقم 17',
      )
    },
  )

  it('with a layout, the number is a listing number, not a page number (en and ar)', () => {
    const facts = { ...withLayout, ...AFTER_DOWN, page: 'Page 62, position 3' }
    for (const event of PAYMENT_EVENTS) {
      const en = paymentEmail(event, facts)
      expect(en.text, event).not.toMatch(/page number/i)
      const ar = paymentEmail(event, { ...facts, locale: 'ar' })
      expect(ar.text, event).not.toContain('رقم الصفحة')
    }
    expect(paymentEmail('E1', facts).text).toContain('Listing number 17 is reserved for you.')
    expect(paymentEmail('E1', facts).text).toContain('the listing number is released')
    expect(paymentEmail('E1', { ...facts, locale: 'ar' }).text).toContain(
      'رقم الإعلان 17 محجوز لك.',
    )
    expect(unpaidTeamEmail(facts).text).toContain('Listing number (released)')
  })

  it('without a layout (legacy), the wording stays "page number"', () => {
    expect(paymentEmail('E1', BASE).text).toContain('Page number 17 is reserved for you.')
    expect(paymentEmail('E1', BASE).text).toContain('the page number is released')
    expect(paymentEmail('E1', { ...BASE, locale: 'ar' }).text).toContain('رقم الصفحة 17 محجوز لك.')
    expect(unpaidTeamEmail(BASE).text).toContain('Page number (released)')
  })
})

/** A form of several magazine places (1 December 2026). */
describe('several places', () => {
  const places = [
    { issue: 'All Lebanon 2026', layout: 'Half page', page: 'Page 62, position 3', number: 362 },
    { issue: 'South 2026', layout: 'Full page', page: 'Page 12', number: 12 },
  ]
  const many = { pageNumber: null, layout: 'Half page + Full page', places }

  it('lists each place on its own line, in en and ar', () => {
    const { en, ar } = both('E1', many)
    expect(en.text).toContain(
      'Place 1 · Issue: All Lebanon 2026 · Layout: Half page · Page 62, position 3 · No. 362',
    )
    expect(en.text).toContain('Place 2 · Issue: South 2026 · Layout: Full page · Page 12 · No. 12')
    expect(ar.text).toContain('المكان 2')
    expect(ar.text).toContain('الصفحة 12')
  })

  it('speaks of the reservation being released, not one number', () => {
    const { en, ar } = both('E1', many)
    expect(en.text).toContain('the reservation is released')
    expect(en.text).not.toContain('is reserved for you')
    expect(ar.text).toContain('الحجز')
  })

  it('reads a one-place form exactly as before', () => {
    const one = paymentEmail('E1', { ...BASE, layout: 'Half page', places: [places[0]!] })
    expect(one.text).toContain('Listing number 17 is reserved for you.')
    expect(one.text).not.toContain('Place 1')
  })
})

describe('E11: refund sent', () => {
  it('says what was returned, never "$0", and what is still to come', () => {
    const all = both('E11', { received: 500, refunded: 500 })
    expect(all.en.subject).toBe('Your downpayment has been returned')
    expect(all.en.text).toContain(
      'We have returned $500 for Cafe Cedar by Whish to the number you paid from.',
    )
    expect(all.en.text).not.toContain('$0')
    expect(all.en.text).not.toContain('remaining')
    expect(all.ar.text).toContain('أعدنا إليك')
    const part = both('E11', { received: 500, refunded: 200 })
    expect(part.en.text).toContain('We have returned $200')
    expect(part.en.text).toContain('The remaining $300 will follow soon.')
  })

  it('follows a cash downpayment', () => {
    const { en } = both('E11', { paysBy: 'cash', received: 500, refunded: 500 })
    expect(en.text).toContain('We have returned $500 for Cafe Cedar in cash at our office.')
  })
})

describe('the price label follows the term (Settings)', () => {
  it('says one year at 12 months, and the term otherwise', () => {
    expect(paymentEmail('E1', { ...BASE }).text).toContain('Price for one year')
    expect(paymentEmail('E1', { ...BASE, termMonths: 12 }).text).toContain('Price for one year')
    expect(paymentEmail('E1', { ...BASE, termMonths: 6 }).text).toContain('Price for 6 months')
    expect(paymentEmail('E1', { ...BASE, termMonths: 24 }).text).toContain('Price for 2 years')
    expect(paymentEmail('E2', { ...BASE, ...AFTER_DOWN, termMonths: 1 }).text).toContain(
      'Price for 1 month',
    )
    expect(paymentEmail('E1', { ...BASE, locale: 'ar', termMonths: 6 }).text).toContain(
      'السعر لمدة 6 أشهر',
    )
  })
})

describe('the logo loads from the live site', () => {
  // A mail app cannot reach localhost or the password-protected staging site
  // (2 December 2026: the logo showed broken in test emails).
  it('points at vardenia.com whatever site sends the email', () => {
    const mail = paymentEmail('E1', { ...BASE, origin: 'http://localhost:3000' })
    expect(mail.html).toContain('src="https://vardenia.com/brand/tourism-magazine-wordmark.png"')
    expect(mail.html).not.toContain('localhost:3000/brand')
  })

  it('can be pointed elsewhere, and ignores a broken value', () => {
    expect(emailAssetOrigin('https://cdn.example.org/x')).toBe('https://cdn.example.org')
    expect(emailAssetOrigin('not a url')).toBe('https://vardenia.com')
    expect(emailAssetOrigin('')).toBe('https://vardenia.com')
  })
})
