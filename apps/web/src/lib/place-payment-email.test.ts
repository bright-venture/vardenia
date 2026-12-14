import { describe, expect, it } from 'vitest'

import {
  emailDate,
  emailDueTime,
  paymentEmail,
  unpaidTeamEmail,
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
    expect(paymentEmail('E1', BASE).subject).toBe('Pay the down payment for Cafe Cedar')
  })
})

describe('paying Vardenia in cash at the office', () => {
  const cash = (event: Parameters<typeof both>[0]) => both(event, { paysBy: 'cash' })

  it('E1 asks for the down payment in cash at the office first, Whish only as the fallback', () => {
    const { en, ar } = cash('E1')
    expect(en.html).toContain('>Dear Sami,</p>')
    expect(en.text).toContain('\nDear Sami,\n')
    expect(en.text).toContain('Down payment: $500')
    expect(en.text).toContain('Pay by: 1 December 2026, 2:00 pm Beirut time')
    expect(en.text).toContain('Pay in cash at our office.')
    expect(en.text).toContain('Bring your reference VD-42 with you.')
    expect(en.text).toContain('we refund your initial payment.')
    expect(en.text).toContain('the initial payment is retained under the terms.')
    // Cash comes first; Whish is offered once, for an owner who cannot come.
    expect(en.text.indexOf('Pay in cash at our office.')).toBeLessThan(en.text.indexOf('Whish'))
    expect(en.text).toContain(
      "Can't come to the office? You can also pay in the Whish app: open Vardenia, enter the phone number you gave in the form, and write your reference VD-42 in the Note field if you can.",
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
      "Can't come to the office? You can also pay in the Whish app: open Vardenia, enter the phone number you gave in the form, and write your reference VD-42 in the Note field if you can.",
    )
    const refund = cash('E5')
    expect(refund.en.text).toContain('contact you with the refund arrangements')
    expect(refund.en.text).not.toMatch(/Whish/)
  })

  // The refund emails name no method since 14 December 2026 (revised wording):
  // E5 says the team will be in touch, E11 says the recorded refund method.
  it('names no refund method, however the down payment came in', () => {
    for (const refundBy of ['cash', 'whish'] as const) {
      const notAccepted = both('E5', { paysBy: 'cash', refundBy, received: 500 })
      expect(notAccepted.en.text).toContain('We will refund $500 and contact you')
      const sent = both('E11', { paysBy: 'whish', refundBy, received: 500, refunded: 500 })
      expect(sent.en.text).toContain(
        'We have refunded $500 for Cafe Cedar via the recorded refund method.',
      )
      for (const text of [notAccepted.en.text, sent.en.text]) {
        expect(text).not.toMatch(/Whish|in cash at our office/)
      }
      expect(sent.ar.text).toContain('عبر طريقة الاسترداد المسجّلة')
    }
  })

  it('offers the rest by Whish or in cash, whatever the down payment was', () => {
    for (const paysBy of ['cash', 'whish', null] as const) {
      for (const event of ['E3', 'E4'] as const) {
        const { en, ar } = both(event, { paysBy })
        expect(en.text, `${event} ${paysBy}`).toContain(
          'in the Whish app (open Vardenia) or in cash at our office',
        )
        expect(ar.text, `${event} ${paysBy}`).toContain(
          'عبر تطبيق Whish (افتح Vardenia) أو نقدًا في مكتبنا',
        )
      }
    }
    expect(both('E3').en.text).toContain(
      'By Whish: in the app, enter the phone number you gave in the form, and write your reference VD-42 in the Note field if you can. In cash: bring your reference with you.',
    )
  })

  it('gives every Whish payer the same steps, reminders included, with no number', () => {
    const steps =
      'In the app, enter the phone number you gave in the form, and write your reference VD-42 in the Note field if you can.'
    const stepsAr =
      'أدخل في التطبيق رقم الهاتف الذي كتبته في النموذج، واكتب مرجعك VD-42 في خانة الملاحظة إن أمكن.'
    for (const event of ['E1', 'E1c'] as const) {
      const { en, ar } = both(event, { paysBy: 'whish' })
      expect(en.text, event).toContain(steps)
      expect(ar.text, event).toContain(stepsAr)
      expect(en.text, event).not.toMatch(/enter the amount|wa\.me|\+961/i)
    }
    for (const event of ['E3', 'E4', 'E9'] as const) {
      const { en } = both(event, { paysBy: 'whish', received: 500, stillToPay: 500 })
      expect(en.text, event).toContain(
        'enter the phone number you gave in the form, and write your reference VD-42 in the Note field',
      )
      expect(en.text, event).not.toMatch(/enter the amount|wa\.me|\+961/i)
    }
  })

  it('tells a cash payer the kiosk payment needs nothing more', () => {
    expect(cash('E1').en.text).toContain('Paid at the kiosk? We’ll review your submission.')
    expect(cash('E1').ar.text).toContain('دفعت الدفعة الأولى في الكشك؟')
    expect(both('E1').en.text).not.toContain('kiosk')
  })

  it('reads an owner with no choice (older rows) as Whish, as before', () => {
    const { en } = both('E1', { paysBy: null })
    expect(en.text).toContain('in the Whish app (open Vardenia)')
  })
})

describe('E9: deadline extended', () => {
  it('gives the new down payment date, says it replaces the old one, and how to pay', () => {
    const { en, ar } = both('E9', {
      downpaymentDueAt: '2026-12-10T10:00:00.000Z',
      balanceDueAt: null,
    })
    expect(en.subject).toBe('New deadline for Cafe Cedar: 10 December 2026, 12:00 pm')
    expect(en.text).toContain('extended the deadline to pay the down payment of $500')
    expect(en.text).toContain('The new date is 10 December 2026, 12:00 pm.')
    expect(en.text).toContain('This date replaces the one in our earlier emails.')
    expect(en.text).toContain('in the Whish app (open Vardenia)')
    expect(ar.text).toContain('مدّدنا مهلة دفع الدفعة الأولى')
    expect(ar.text).toContain('يحلّ محلّ الموعد')
  })

  it('for the rest, gives its new date and offers Whish or cash', () => {
    const { en } = both('E9', { ...AFTER_DOWN, balanceDueAt: '2027-02-05T10:00:00.000Z' })
    expect(en.text).toContain('the rest of the price')
    expect(en.text).toContain('The new date is 5 February 2027.')
    expect(en.text).toContain('in the Whish app (open Vardenia) or in cash at our office')
  })

  it('follows a cash down payment', () => {
    const { en } = both('E9', {
      paysBy: 'cash',
      downpaymentDueAt: '2026-12-10T10:00:00.000Z',
      balanceDueAt: null,
    })
    expect(en.text).toContain('Pay it in cash at our office by 10 December 2026, 12:00 pm.')
    expect(en.text).toContain(
      "Can't come to the office? You can also pay in the Whish app: open Vardenia, enter the phone number you gave in the form, and write your reference VD-42 in the Note field if you can.",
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

describe('E12: places changed', () => {
  const changes = [
    {
      kind: 'removed' as const,
      place: { issue: 'Summer', layout: 'Half page', page: 'Page 2, position 1', number: 12 },
    },
    {
      kind: 'moved' as const,
      from: { issue: 'Summer', layout: 'Half page', page: 'Page 3, position 1', number: 20 },
      place: { issue: 'Summer', layout: 'Half page', page: 'Page 4, position 2', number: 31 },
    },
    {
      kind: 'added' as const,
      place: { issue: 'Winter', layout: 'Full page', page: 'Page 9', number: 40 },
    },
  ]

  it('lists what changed and asks for the new down payment while it is awaited', () => {
    const { en, ar } = both('E12', {
      formState: 'awaiting_downpayment',
      placeChanges: changes,
      price: 1500,
      downpaymentAmount: 750,
      stillToPay: 1500,
    })
    expect(en.subject).toBe('Your magazine places were updated: Cafe Cedar')
    expect(en.text).toContain(
      'Removed: Issue: Summer · Layout: Half page · Page 2, position 1 · No. 12',
    )
    expect(en.text).toContain('Moved: Issue: Summer')
    expect(en.text).toContain('→')
    expect(en.text).toContain('Added: Issue: Winter · Layout: Full page · Page 9 · No. 40')
    expect(en.text).toContain('Your down payment is now $750.')
    expect(en.text).toContain('in the Whish app (open Vardenia)')
    expect(ar.text).toContain('تمت إزالة')
    expect(ar.text).toContain('تمت إضافة')
    expect(ar.text).toContain('تم نقل')
    expect(ar.text).toContain('الدفعة الأولى أصبحت')
  })

  it('asks for the rest, by the deadline, once accepted (also after a paid form stepped back)', () => {
    const { en } = both('E12', {
      formState: 'accepted',
      placeChanges: changes,
      price: 1500,
      received: 1000,
      stillToPay: 500,
    })
    expect(en.text).toContain('Please pay the rest, $500,')
    expect(en.text).toContain('by 24 December 2026')
    expect(en.text).toContain('Received')
  })

  it('does not ask for money in review, and says nothing is left when fully paid', () => {
    const review = both('E12', {
      formState: 'pending',
      placeChanges: changes,
      price: 1500,
      received: 500,
      stillToPay: 1000,
    })
    expect(review.en.text).toContain('Once it is accepted, you pay the rest ($1000)')
    expect(review.en.text).not.toContain('Please pay')
    const paid = both('E12', {
      formState: 'paid',
      placeChanges: changes,
      received: 1000,
      stillToPay: 0,
    })
    expect(paid.en.text).toContain('There is nothing more to pay')
    expect(paid.ar.text).toContain('لا يوجد أي مبلغ آخر للدفع')
  })
})

describe('E1: submitted, pay the down payment', () => {
  it('puts the amount and the Beirut deadline before the reservation details', () => {
    const { en, ar } = both('E1', { downpaymentDueAt: '2026-12-08T18:00:00.000Z' })
    expect(en.html).toMatch(
      /Down payment.*?\$500.*?8 December 2026.*?8:00 pm Beirut time.*?Reservation details/s,
    )
    expect(ar.html).toMatch(/الدفعة الأولى.*?\$500.*?8:00 م بتوقيت بيروت.*?تفاصيل الحجز/s)
  })

  it('avoids displaying an empty deadline for older reservations', () => {
    const { en, ar } = both('E1', { downpaymentDueAt: null })
    expect(en.text).not.toMatch(/Pay by:|the deadline|Invalid Date/)
    expect(ar.html).not.toMatch(/آخر موعد للدفع|Invalid Date/)
    expect(en.text).toContain('Down payment: $500')
  })

  it('asks for the down payment by Whish to the company number, with the deadline', () => {
    const { en, ar } = both('E1')
    expect(en.html).toContain('$500')
    expect(en.html).toContain('$1000')
    expect(en.html).toContain('in the Whish app (open Vardenia)')
    expect(en.html).not.toContain('+96179300350')
    expect(en.html).toContain('1 December 2026')
    expect(en.html).toContain('Page number 17 is reserved for you.')
    expect(en.text).toContain('pay the remaining $500 within 30 days of acceptance')
    // The first version's promise is gone: the down payment comes first now.
    expect(en.html).not.toMatch(/pay only if we accept/i)
    expect(ar.html).toContain('$500')
    expect(ar.html).toContain('عبر تطبيق Whish (افتح Vardenia)')
    expect(ar.html).not.toContain('+96179300350')
    expect(ar.html).toContain('الدفعة الأولى')
    expect(ar.html).toContain('2026')
  })
})

describe('no WhatsApp and no Whish number in the payment emails', () => {
  it('has no WhatsApp link, button or line, and no number to pay to, whoever pays and however', () => {
    for (const event of PAYMENT_EVENTS) {
      for (const paysBy of ['whish', 'cash', null] as const) {
        const { en, ar } = both(event, { paysBy })
        for (const mail of [en, ar]) {
          const all = `${mail.html}\n${mail.text}`
          expect([event, paysBy, /wa\.me|whatsapp|واتساب/i.test(all)]).toEqual([
            event,
            paysBy,
            false,
          ])
          expect([event, paysBy, all.includes('96179300350')]).toEqual([event, paysBy, false])
        }
      }
    }
  })
})

describe('E1c: down payment reminder', () => {
  it('reminds of the amount, the number and the deadline', () => {
    const { en, ar } = both('E1c')
    expect(en.subject).toBe('Reminder: the down payment for Cafe Cedar')
    expect(en.html).toContain('$500')
    expect(en.html).toContain('in the Whish app (open Vardenia)')
    expect(en.html).not.toContain('+96179300350')
    expect(en.html).toContain('1 December 2026')
    expect(ar.subject).toContain('تذكير')
    expect(ar.html).toContain('$500')
  })
})

describe('E2: down payment received', () => {
  it('says what was received and that the review starts', () => {
    const { en, ar } = both('E2', AFTER_DOWN)
    expect(en.html).toContain('We received your down payment of $500 for Cafe Cedar')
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
      'Pay the rest, $600, in the Whish app (open Vardenia) or in cash at our office within 1 month (30 days)',
    )
    expect(en.html).toContain('24 December 2026')
    expect(ar.html).toContain('$600')
    expect(ar.html).toContain('عبر تطبيق Whish (افتح Vardenia)')
    expect(ar.html).not.toContain('+96179300350')
  })
})

describe('E4: reminder of the rest', () => {
  it('reminds of what is still to pay and when', () => {
    const { en, ar } = both('E4', AFTER_DOWN)
    expect(en.subject).toBe('Reminder: the rest for Cafe Cedar is due on 24 December 2026')
    expect(en.html).toContain('$500')
    expect(en.html).toContain('in the Whish app (open Vardenia)')
    expect(en.html).not.toContain('+96179300350')
    expect(ar.html).toContain('$500')
  })
})

describe('E5: not accepted, refund coming', () => {
  it('says the down payment will be refunded and the team will be in touch', () => {
    const { en, ar } = both('E5', AFTER_DOWN)
    expect(en.html).toContain('We will refund $500 and contact you with the refund arrangements.')
    expect(en.html).toContain('17 (released)')
    expect(ar.html).toContain('ونتواصل معك بشأن ترتيبات الاسترداد')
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
    expect(en.html).toMatch(/please submit a new application/)
    expect(en.html).toContain('https://vardenia.example/magazine-places')
    expect(ar.html).toContain('https://vardenia.example/ar/magazine-places')
    expect(ar.html).toContain('طلب جديد')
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
  it('says the down payment time is over, the number released, submit a new form', () => {
    const { en, ar } = both('E7')
    expect(en.subject).toBe('The time to pay the down payment is over')
    expect(en.html).toContain('17 (released)')
    expect(en.html).toContain('1 December 2026')
    expect(en.html).toMatch(/submit a new application/)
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
    expect(all.en.subject).toBe('Your down payment has been returned')
    expect(all.en.text).toContain(
      'We have refunded $500 for Cafe Cedar via the recorded refund method.',
    )
    expect(all.en.text).not.toContain('$0')
    expect(all.en.text).not.toContain('remaining')
    expect(all.ar.text).toContain('أعدنا إليك')
    const part = both('E11', { received: 500, refunded: 200 })
    expect(part.en.text).toContain('We have refunded $200')
    expect(part.en.text).toContain('The remaining $300 will follow soon.')
  })

  it('names no method for a cash down payment either', () => {
    const { en } = both('E11', { paysBy: 'cash', received: 500, refunded: 500 })
    expect(en.text).toContain(
      'We have refunded $500 for Cafe Cedar via the recorded refund method.',
    )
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

describe('the website-only form (7 December 2026)', () => {
  const WEBSITE: PaymentEmailFacts = {
    ...BASE,
    website: true,
    pageNumber: null,
    price: 120,
    downpaymentAmount: 120,
    stillToPay: 120,
    balanceDueAt: null,
  }
  const site = (event: (typeof PAYMENT_EVENTS)[number], over: Partial<PaymentEmailFacts> = {}) => ({
    en: paymentEmail(event, { ...WEBSITE, ...over, locale: 'en' }),
    ar: paymentEmail(event, { ...WEBSITE, ...over, locale: 'ar' }),
  })
  const PAID = { received: 120, stillToPay: 0 }
  const REFUNDED = { received: 120, refunded: 120, stillToPay: 0 }

  it('E1 asks for the full amount, never a down payment, a rest or a page number', () => {
    const { en, ar } = site('E1')
    expect(en.subject).toBe('Pay for the website listing of Cafe Cedar')
    expect(en.text).toContain('Pay the full amount')
    expect(en.text).toContain('$120')
    expect(en.text).toContain('VD-42')
    for (const word of ['downpayment', 'the rest', 'magazine', 'page number']) {
      expect(en.text.toLowerCase()).not.toContain(word)
    }
    expect(ar.text).toContain('ادفع المبلغ كاملاً')
    expect(ar.text).not.toContain('الدفعة الأولى')
  })

  it('E1 for a paid extra branch says extra branch, not website listing (11 December 2026)', () => {
    const { en, ar } = site('E1', { branch: true })
    expect(en.subject).toBe('Pay for your extra branch, Cafe Cedar')
    expect(en.text).toContain('The free branches of this brand are used')
    expect(en.text).toContain('Pay the full amount')
    expect(en.text).toContain('VD-42')
    expect(en.text.toLowerCase()).not.toContain('website listing')
    expect(ar.subject).toContain('الفرع الإضافي')
  })

  it.each(['E1c', 'E2', 'E3paid', 'E7', 'E9', 'E11'] as const)(
    '%s says payment, not down payment, in en and ar',
    (event) => {
      const over = event === 'E2' || event === 'E3paid' ? PAID : event === 'E11' ? REFUNDED : {}
      const { en, ar } = site(event, over)
      expect(en.text).toContain('VD-42')
      expect(en.subject.toLowerCase()).not.toContain('downpayment')
      expect(en.text.toLowerCase()).not.toContain('downpayment')
      expect(en.text.toLowerCase()).not.toContain('the rest')
      expect(ar.text).not.toContain('الدفعة الأولى')
      expect(ar.text).toContain('VD-42')
    },
  )

  it('E7 links to the website form, not the magazine form', () => {
    const { en } = site('E7')
    expect(en.html).toContain('/website-listing')
    expect(en.html).not.toContain('/magazine-places')
  })

  it('E3paid promises the listing, not a page', () => {
    const { en } = site('E3paid', PAID)
    expect(en.text).toContain('listing is published')
    expect(en.text).not.toContain('your page')
  })

  it('leaves the magazine wording alone when the flag is off', () => {
    expect(paymentEmail('E1', { ...BASE }).subject).toBe('Pay the down payment for Cafe Cedar')
  })
})
