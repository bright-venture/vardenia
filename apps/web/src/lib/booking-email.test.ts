import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import {
  bookingConfirmationContent,
  bookingOutcomeContent,
  notifyVenueOfBooking,
  outcomeFor,
  venueCancellationContent,
  venueRequestContent,
} from './booking-email'
import { reportError } from './report'

// The real reporter boots Payload and writes to the database.
vi.mock('./report', () => ({ reportError: vi.fn(async () => {}) }))

/**
 * The confirmation email.
 *
 * Often the first message anyone receives from Vardenia, which makes it the one
 * that decides whether the next lands in an inbox or a junk folder. The tests
 * that matter are about the two things that would make it wrong rather than
 * merely plain: a time shown in the wrong zone, and a "confirmed" sent for a
 * booking that is only requested.
 */

const BASE = {
  name: 'Sami Khoury',
  reference: '7VTXR24B',
  // 19:00 UTC on 1 March 2027. Beirut is UTC+2 in March, so 21:00 local.
  start: new Date('2027-03-01T19:00:00.000Z'),
  end: new Date('2027-03-01T21:00:00.000Z'),
  partySize: 4,
  locale: 'en' as const,
  // A fixed clock, before every cut-off below, so these tests do not change
  // their answer once the dates pass (final review: a past cut-off is worded
  // differently).
  now: new Date('2027-02-01T00:00:00.000Z'),
}

describe('a confirmed booking', () => {
  const content = bookingConfirmationContent({ ...BASE, status: 'confirmed' })!

  it('says it is confirmed', () => {
    expect(content.subject).toMatch(/confirmed/i)
    expect(content.text).toMatch(/confirmed/i)
  })

  it('carries the reference, which is the whole receipt', () => {
    expect(content.text).toContain('7VTXR24B')
    expect(content.html).toContain('7VTXR24B')
  })

  /**
   * The one that is wrong in a way the reader cannot detect. The instant is
   * stored in UTC and the customer is standing in Lebanon; a confirmation
   * saying 19:00 for a 21:00 table looks entirely plausible.
   */
  it('shows the time in Beirut, not UTC', () => {
    expect(content.text).toContain('21:00')
    expect(content.text).not.toMatch(/\b19:00\b/)
  })

  it('has a plain-text part as well as HTML', () => {
    expect(content.text.length).toBeGreaterThan(40)
    expect(content.text).not.toContain('<')
    expect(content.html).toContain('<!doctype html>')
  })

  /**
   * A message whose only content is a link is the shape of phishing, and there
   * is nothing to click yet in any case - no booking management page exists.
   */
  it('contains no web links at all', () => {
    // The design's signature carries the contact address (mailto:), which is
    // not a page to visit; no web link appears.
    expect(content.html).not.toMatch(/<a\s[^>]*href="https?:/i)
    expect(content.text).not.toMatch(/https?:\/\//)
  })

  it('names the party size', () => {
    expect(content.text).toContain('4')
  })
})

describe('a pending booking', () => {
  const content = bookingConfirmationContent({ ...BASE, status: 'pending' })!

  /**
   * The distinction the whole status model exists for. Telling somebody their
   * table is confirmed when the venue has not agreed is how a person arrives to
   * no table, holding an email that says otherwise.
   */
  it('never claims to be confirmed', () => {
    expect(content.subject).not.toMatch(/\bconfirmed\b/i)
    expect(content.text).not.toMatch(/booking confirmed/i)
    expect(content.html).not.toMatch(/booking confirmed/i)
  })

  it('says plainly that nothing is reserved yet', () => {
    expect(content.text).toMatch(/nothing is reserved yet/i)
  })
})

describe('Arabic', () => {
  const content = bookingConfirmationContent({ ...BASE, status: 'confirmed', locale: 'ar' })!

  it('is written in Arabic', () => {
    expect(content.subject).toMatch(/[؀-ۿ]/)
    expect(content.text).toMatch(/[؀-ۿ]/)
  })

  it('sets the document direction to right-to-left', () => {
    expect(content.html).toContain('dir="rtl"')
    expect(content.html).toContain('lang="ar"')
  })

  it('still carries the reference unchanged', () => {
    expect(content.text).toContain('7VTXR24B')
  })
})

/**
 * The eight languages added after these emails were written. Every caller
 * narrowed the booking's language to English or Arabic, so a customer who
 * booked in French was written to in English - and an Urdu email, had one been
 * sent, would have been laid out left-to-right.
 */
describe('the other eight languages', () => {
  it('writes a French confirmation in French, with a French date', () => {
    const content = bookingConfirmationContent({ ...BASE, status: 'confirmed', locale: 'fr' })!
    expect(content.subject).toBe('Votre réservation est confirmée')
    // 1 March 2027 is a Monday; 21:00 in Beirut.
    expect(content.text).toContain('lundi 1 mars')
    expect(content.text).toContain('21:00')
    expect(content.html).toContain('lang="fr"')
    expect(content.html).toContain('dir="ltr"')
  })

  it('lays an Urdu email out right-to-left, as it does Arabic', () => {
    const content = bookingConfirmationContent({ ...BASE, status: 'confirmed', locale: 'ur' })!
    expect(content.html).toContain('dir="rtl"')
    expect(content.subject).toMatch(/[؀-ۿ]/)
  })

  it.each(['fr', 'es', 'pt', 'ru', 'zh', 'hi', 'bn', 'ur'] as const)(
    'writes every message in %s rather than in English',
    (locale) => {
      const english = bookingConfirmationContent({ ...BASE, status: 'pending' })!
      const pending = bookingConfirmationContent({ ...BASE, status: 'pending', locale })!
      expect(pending.subject).not.toBe(english.subject)

      for (const outcome of ['confirmed', 'declined', 'cancelled', 'expired'] as const) {
        const en = bookingOutcomeContent({ ...BASE, outcome })
        const other = bookingOutcomeContent({ ...BASE, outcome, locale, reason: 'Full tonight' })
        expect(other.subject, outcome).not.toBe(en.subject)
        expect(other.text, `${outcome} keeps the reference`).toContain('7VTXR24B')
      }
    },
  )
})

/**
 * A request declined because nobody answered it. The guest must learn that
 * the venue did not reply, not that it refused, and no "the business said"
 * line may appear: nobody at the venue said anything.
 */
describe('a stay confirmed straight away (revised wording, 14 December 2026)', () => {
  it('says the stay is confirmed, not that a table is booked', () => {
    const stay = bookingConfirmationContent({
      ...BASE,
      status: 'confirmed',
      start: new Date('2026-12-21T13:00:00Z'),
      end: new Date('2026-12-23T09:00:00Z'),
    })!
    expect(stay.text).toContain('Your stay is confirmed.')
    expect(stay.text).not.toContain('Your table is booked')
    const table = bookingConfirmationContent({ ...BASE, status: 'confirmed' })!
    expect(table.text).toContain('Your table is booked.')
  })
})

describe('a request nobody answered', () => {
  it('says the venue did not answer, rather than that it refused', () => {
    const mail = bookingOutcomeContent({ ...BASE, outcome: 'expired' })
    expect(mail.subject).toBe('Your booking request was not answered')
    expect(mail.text).toContain('did not respond before the response deadline')
    expect(mail.text).toContain('Your booking request has expired')
    expect(mail.text).not.toContain('was not able to take')
    expect(mail.text).toContain('7VTXR24B')
  })

  it('never prints a reason as if the venue had given one', () => {
    const mail = bookingOutcomeContent({ ...BASE, outcome: 'expired', reason: 'Full tonight' })
    expect(mail.text).not.toContain('The business said')
    expect(mail.text).not.toContain('Full tonight')
  })

  it('is never chosen from statuses alone', () => {
    // Silence and a refusal look the same in the status; only the sweep knows.
    expect(outcomeFor('pending', 'cancelled')).toBe('declined')
  })
})

describe('a decline with what the restaurant can offer today', () => {
  const declined = { ...BASE, outcome: 'declined' as const }

  it('prints the reason and, under it, the availability', () => {
    const mail = bookingOutcomeContent({
      ...declined,
      reason: 'Fully booked',
      availability: 'A table for 2 at 21:30',
    })
    expect(mail.text).toContain('The business said: Fully booked')
    expect(mail.text).toContain('What the restaurant can offer today: A table for 2 at 21:30')
    expect(mail.text.indexOf('Fully booked')).toBeLessThan(mail.text.indexOf('21:30'))
    expect(mail.html).toContain('A table for 2 at 21:30')
  })

  it('prints only the reason when that is all there is', () => {
    const mail = bookingOutcomeContent({ ...declined, reason: 'Fully booked' })
    expect(mail.text).toContain('Fully booked')
    expect(mail.text).not.toContain('can offer today')
  })

  it('prints only the availability when there is no reason', () => {
    const mail = bookingOutcomeContent({ ...declined, availability: 'Tables from 22:00' })
    expect(mail.text).toContain('What the restaurant can offer today: Tables from 22:00')
    expect(mail.text).not.toContain('The business said')
  })

  it('keeps the default sentence when neither is given', () => {
    const plain = bookingOutcomeContent(declined)
    const blank = bookingOutcomeContent({ ...declined, reason: ' ', availability: '  ' })
    expect(blank.text).toBe(plain.text)
    expect(plain.text).not.toContain('can offer today')
  })

  it('escapes it in the html', () => {
    const mail = bookingOutcomeContent({ ...declined, availability: '<b>x</b>' })
    expect(mail.html).not.toContain('<b>x</b>')
  })

  it('is not printed on a confirmation or an expired request', () => {
    for (const outcome of ['confirmed', 'expired'] as const) {
      const mail = bookingOutcomeContent({ ...BASE, outcome, availability: 'Tables from 22:00' })
      expect(mail.text, outcome).not.toContain('Tables from 22:00')
    }
  })

  it.each(['ar', 'fr', 'es', 'pt', 'ru', 'zh', 'hi', 'bn', 'ur'] as const)(
    'is labelled in %s, not in English',
    (locale) => {
      const mail = bookingOutcomeContent({ ...declined, locale, availability: 'Tables from 22:00' })
      expect(mail.text).toContain('Tables from 22:00')
      expect(mail.text).not.toContain('What the restaurant can offer today')
    },
  )
})

/**
 * A restaurant's cancellation notice (Task 7, B10), stated in the
 * confirmation: "Free cancellation until {time}; after that, please call the
 * restaurant", the time in Beirut. 2 h before a 21:00 table is 19:00.
 */
describe('the cancellation notice in the confirmation', () => {
  const cancelUntil = new Date('2027-03-01T17:00:00.000Z') // 19:00 in Beirut

  it('is stated on a booking confirmed on the spot', () => {
    const mail = bookingConfirmationContent({ ...BASE, status: 'confirmed', cancelUntil })!
    expect(mail.text).toMatch(
      /Free cancellation until .*19:00; after that, please call the restaurant\./,
    )
    expect(mail.text).toContain('Monday')
    expect(mail.html).toContain('please call the restaurant')
  })

  it('is stated when the restaurant accepts a request', () => {
    const mail = bookingOutcomeContent({ ...BASE, outcome: 'confirmed', cancelUntil })
    expect(mail.text).toMatch(
      /Free cancellation until .*19:00; after that, please call the restaurant\./,
    )
  })

  it('speaks of the venue for a nightlife table, never the restaurant', () => {
    const args = { ...BASE, outcome: 'confirmed', cancelWording: 'venue', heldFor: 'open' } as const
    const open = bookingOutcomeContent({ ...args, cancelUntil })
    expect(open.text).toMatch(
      /Free cancellation until .*19:00; after that, please call the venue\./,
    )
    expect(open.text).toContain('your table is yours until the venue closes')
    const passed = bookingOutcomeContent({
      ...args,
      cancelUntil,
      now: new Date('2027-03-01T18:00:00Z'),
    })
    expect(passed.text).toContain('to cancel, please call the venue.')
    expect(open.text + passed.text).not.toMatch(/restaurant/i)
  })

  it('is not stated without a notice', () => {
    const mail = bookingConfirmationContent({ ...BASE, status: 'confirmed' })!
    expect(mail.text).not.toContain('Free cancellation')
    const outcome = bookingOutcomeContent({ ...BASE, outcome: 'confirmed' })
    expect(outcome.text).not.toContain('Free cancellation')
  })

  it('is not stated on a request still waiting, or on bad news', () => {
    const pending = bookingConfirmationContent({ ...BASE, status: 'pending', cancelUntil })!
    expect(pending.text).not.toContain('Free cancellation')
    for (const outcome of ['declined', 'cancelled', 'expired', 'completed'] as const) {
      const mail = bookingOutcomeContent({ ...BASE, outcome, cancelUntil })
      expect(mail.text, outcome).not.toContain('Free cancellation')
    }
  })

  it.each(['ar', 'fr', 'es', 'pt', 'ru', 'zh', 'hi', 'bn', 'ur'] as const)(
    'is written in %s, not in English',
    (locale) => {
      const en = bookingOutcomeContent({ ...BASE, outcome: 'confirmed', cancelUntil })
      const mail = bookingOutcomeContent({ ...BASE, outcome: 'confirmed', locale, cancelUntil })
      const plain = bookingOutcomeContent({ ...BASE, outcome: 'confirmed', locale })
      expect(mail.text).not.toContain('Free cancellation')
      expect(mail.text).not.toBe(plain.text)
      expect(en.text).toContain('Free cancellation')
    },
  )
})

/**
 * Task 12b: a hotel room or guest-house stay states the same cut-off, worded
 * for the property (no "free": a room rate may be non-refundable, see the
 * report), and only on a confirmed booking.
 */
describe('the cancellation notice for a stay', () => {
  const cancelUntil = new Date('2027-02-28T13:00:00.000Z') // 15:00 in Beirut

  it('is stated on a stay confirmed on the spot, and on acceptance', () => {
    const now = bookingConfirmationContent({
      ...BASE,
      status: 'confirmed',
      cancelUntil,
      cancelWording: 'stay',
    })!
    const later = bookingOutcomeContent({
      ...BASE,
      outcome: 'confirmed',
      cancelUntil,
      cancelWording: 'stay',
    })
    for (const mail of [now, later]) {
      expect(mail.text).toMatch(
        /You can cancel online until .*15:00; after that, please contact the property\./,
      )
      expect(mail.text).not.toMatch(/restaurant|Free cancellation/)
      expect(mail.html).toContain('please contact the property')
    }
  })

  it('is not stated on a stay request still waiting', () => {
    const pending = bookingConfirmationContent({
      ...BASE,
      status: 'pending',
      cancelUntil,
      cancelWording: 'stay',
    })!
    expect(pending.text).not.toContain('cancel online')
  })

  it.each(['ar', 'fr', 'es', 'pt', 'ru', 'zh', 'hi', 'bn', 'ur'] as const)(
    'is written in %s, and differs from the restaurant line',
    (locale) => {
      const stay = bookingOutcomeContent({
        ...BASE,
        outcome: 'confirmed',
        locale,
        cancelUntil,
        cancelWording: 'stay',
      })
      const table = bookingOutcomeContent({ ...BASE, outcome: 'confirmed', locale, cancelUntil })
      expect(stay.text).not.toContain('contact the property')
      expect(stay.text).not.toBe(table.text)
    },
  )
})

/**
 * Final review (minor): a booking accepted after its cut-off has passed. "Free
 * cancellation until <a time already gone>" was printed; now a neutral line
 * says online cancellation has closed and to call or contact the venue. The
 * stay wording never says "free".
 */
describe('a cancellation cut-off already passed', () => {
  const cancelUntil = new Date('2027-03-01T17:00:00.000Z')
  const after = new Date('2027-03-01T17:30:00.000Z')
  const atCutoff = cancelUntil

  it('says online cancellation has closed for a table, on acceptance and on the spot', () => {
    for (const now of [after, atCutoff]) {
      const later = bookingOutcomeContent({ ...BASE, now, outcome: 'confirmed', cancelUntil })
      const spot = bookingConfirmationContent({
        ...BASE,
        now,
        status: 'confirmed',
        cancelUntil,
      })!
      for (const mail of [later, spot]) {
        expect(mail.text).not.toContain('Free cancellation')
        expect(mail.text).toContain(
          'Online cancellation has closed for this booking; to cancel, please call the restaurant.',
        )
        expect(mail.html).toContain('Online cancellation has closed')
      }
    }
  })

  it('says it for a stay without "free"', () => {
    const mail = bookingOutcomeContent({
      ...BASE,
      now: after,
      outcome: 'confirmed',
      cancelUntil,
      cancelWording: 'stay',
    })
    expect(mail.text).toContain(
      'Online cancellation has closed for this booking; to cancel, please contact the property.',
    )
    expect(mail.text).not.toMatch(/free|cancel online until/i)
  })

  it('still states the cut-off while it is ahead', () => {
    const mail = bookingOutcomeContent({ ...BASE, outcome: 'confirmed', cancelUntil })
    expect(mail.text).toMatch(/Free cancellation until .*19:00/)
    expect(mail.text).not.toContain('has closed')
  })

  it.each(['ar', 'fr', 'es', 'pt', 'ru', 'zh', 'hi', 'bn', 'ur'] as const)(
    'is written in %s for a table and a stay',
    (locale) => {
      const open = bookingOutcomeContent({ ...BASE, locale, outcome: 'confirmed', cancelUntil })
      const table = bookingOutcomeContent({
        ...BASE,
        locale,
        now: after,
        outcome: 'confirmed',
        cancelUntil,
      })
      const stay = bookingOutcomeContent({
        ...BASE,
        locale,
        now: after,
        outcome: 'confirmed',
        cancelUntil,
        cancelWording: 'stay',
      })
      expect(table.text).not.toContain('Online cancellation')
      expect(table.text).not.toBe(open.text)
      expect(stay.text).not.toBe(table.text)
    },
  )
})

/**
 * PRD B3 (final review): a restaurant guest is told how long the table is
 * held, in the confirmation and on acceptance. Nothing for any other place.
 */
describe('the duration tag of a restaurant table', () => {
  it('says two hours for a 2h table', () => {
    const spot = bookingConfirmationContent({ ...BASE, status: 'confirmed', heldFor: '2h' })!
    const later = bookingOutcomeContent({ ...BASE, outcome: 'confirmed', heldFor: '2h' })
    for (const mail of [spot, later]) {
      expect(mail.text).toContain('Your table is held for 2 hours.')
      expect(mail.html).toContain('Your table is held for 2 hours.')
    }
  })

  it('says until when for a table that closing time cuts short', () => {
    const end = new Date(BASE.start.getTime() + 60 * 60_000)
    const mail = bookingOutcomeContent({ ...BASE, end, outcome: 'confirmed', heldFor: '2h' })
    expect(mail.text).toMatch(
      /Your table is held until \u2066\d{2}:\d{2}\u2069, when the place closes/,
    )
    expect(mail.text).not.toContain('2 hours')
  })

  it('waits for acceptance: not on a request still pending', () => {
    const pending = bookingConfirmationContent({ ...BASE, status: 'pending', heldFor: '2h' })!
    expect(pending.text).not.toContain('held for')
  })

  it('says until closing for an open table', () => {
    const mail = bookingOutcomeContent({ ...BASE, outcome: 'confirmed', heldFor: 'open' })
    expect(mail.text).toContain('Open booking: your table is yours until the restaurant closes.')
  })

  it('says nothing without a tag (hotels, guest houses), nor on bad news', () => {
    const stay = bookingOutcomeContent({ ...BASE, outcome: 'confirmed' })
    expect(stay.text).not.toMatch(/table is|Open booking/)
    for (const outcome of ['declined', 'cancelled', 'expired', 'completed'] as const) {
      const mail = bookingOutcomeContent({ ...BASE, outcome, heldFor: '2h' })
      expect(mail.text, outcome).not.toContain('held for')
    }
  })

  it.each(['ar', 'fr', 'es', 'pt', 'ru', 'zh', 'hi', 'bn', 'ur'] as const)(
    'is written in %s',
    (locale) => {
      const plain = bookingOutcomeContent({ ...BASE, locale, outcome: 'confirmed' })
      const twoHours = bookingOutcomeContent({
        ...BASE,
        locale,
        outcome: 'confirmed',
        heldFor: '2h',
      })
      const open = bookingOutcomeContent({ ...BASE, locale, outcome: 'confirmed', heldFor: 'open' })
      expect(twoHours.text).not.toBe(plain.text)
      expect(open.text).not.toBe(twoHours.text)
      expect(twoHours.text).not.toContain('held for')
    },
  )
})

describe('statuses that are not written about', () => {
  /**
   * Nothing is sent for a cancelled, completed or no-show booking. Those need
   * their own message with their own wording, and quietly reusing the
   * confirmation would tell somebody their cancelled table is booked.
   */
  it.each(['cancelled', 'completed', 'no-show'] as const)('returns null for %s', (status) => {
    expect(bookingConfirmationContent({ ...BASE, status })).toBeNull()
  })
})

describe('escaping', () => {
  /** A name is user input and lands inside HTML. */
  it('escapes a name that contains markup', () => {
    const content = bookingConfirmationContent({
      ...BASE,
      status: 'confirmed',
      name: '<script>alert(1)</script>',
    })!
    expect(content.html).not.toContain('<script>')
    expect(content.html).toContain('&lt;script&gt;')
  })
})

/**
 * What we write when the business answers.
 *
 * The wording carries a factual claim in each case - whether anything was ever
 * reserved - and getting that wrong is worse than saying nothing. A declined
 * request was never held; a cancelled booking was.
 */
describe('outcomeFor', () => {
  it('treats cancelling a pending request as a decline', () => {
    expect(outcomeFor('pending', 'cancelled')).toBe('declined')
  })

  it('treats cancelling a confirmed booking as a cancellation', () => {
    expect(outcomeFor('confirmed', 'cancelled')).toBe('cancelled')
  })

  it('writes about a confirmation', () => {
    expect(outcomeFor('pending', 'confirmed')).toBe('confirmed')
  })

  /**
   * "You did not turn up" is an accusation made from a button pressed at the end
   * of a shift, so a no-show is never written about.
   */
  it('tells the guest about confirmed -> no-show (visit-confirmation, 8 Dec 2026)', () => {
    expect(outcomeFor('confirmed', 'no-show')).toBe('no-show')
  })

  /**
   * The one exception to "nothing about completed": the visit is now over and
   * only now can the guest review it, so they are told so (an invitation, not a
   * statement of attendance). Only from confirmed, the one legal way in.
   */
  it('invites a review when the business marks a confirmed booking completed', () => {
    expect(outcomeFor('confirmed', 'completed')).toBe('completed')
  })

  it('says nothing when the status did not change', () => {
    expect(outcomeFor('confirmed', 'confirmed')).toBeNull()
    expect(outcomeFor('pending', 'pending')).toBeNull()
  })
})

describe('the review invitation, in every language', () => {
  const LOCALES = ['en', 'ar', 'fr', 'es', 'pt', 'ru', 'zh', 'hi', 'bn', 'ur'] as const
  const args = {
    name: 'Sami',
    reference: 'ABCD1234',
    outcome: 'completed' as const,
    start: new Date('2026-10-20T17:00:00.000Z'),
    end: new Date('2026-10-20T19:00:00.000Z'),
    partySize: 2,
    businessName: 'Em <Sherif> & Sons',
  }

  it.each(LOCALES)('is written in %s, with its own subject and wording', (locale) => {
    const content = bookingOutcomeContent({ ...args, locale })
    expect(content.subject.length).toBeGreaterThan(3)
    expect(content.text).toContain('ABCD1234')
    expect(content.html).toContain(`lang="${locale}"`)
    if (locale !== 'en') {
      expect(content.subject).not.toBe(bookingOutcomeContent({ ...args, locale: 'en' }).subject)
    }
  })

  it.each(LOCALES)('names the business, escaped, in %s', (locale) => {
    const content = bookingOutcomeContent({ ...args, locale })
    expect(content.text).toContain('Em <Sherif> & Sons')
    expect(content.html).toContain('Em &lt;Sherif&gt; &amp; Sons')
    expect(content.html).not.toContain('<Sherif>')
  })

  it('keeps right-to-left handling for Arabic and Urdu, and left-to-right for English', () => {
    expect(bookingOutcomeContent({ ...args, locale: 'ar' }).html).toContain('dir="rtl"')
    expect(bookingOutcomeContent({ ...args, locale: 'ur' }).html).toContain('dir="rtl"')
    expect(bookingOutcomeContent({ ...args, locale: 'en' }).html).toContain('dir="ltr"')
  })

  it('tells the guest they can now review, in English', () => {
    expect(bookingOutcomeContent({ ...args, locale: 'en' }).text).toMatch(/review/i)
  })

  it('is real Arabic', () => {
    expect(bookingOutcomeContent({ ...args, locale: 'ar' }).subject).toMatch(/[\u0600-\u06FF]/)
  })

  it.each(LOCALES)('names nobody when the business name could not be read, in %s', (locale) => {
    const named = bookingOutcomeContent({ ...args, locale })
    for (const businessName of [undefined, '', '   ']) {
      const content = bookingOutcomeContent({ ...args, locale, businessName })
      // Not "Vardenia has marked your visit as done": Vardenia did not mark it.
      expect(content.text).not.toContain('Vardenia has marked')
      expect(content.text).not.toContain('{business}')
      expect(content.text).not.toContain('Em <Sherif>')
      expect(content.text).toContain('ABCD1234')
      expect(content.subject).toBe(named.subject)
    }
    // The sentence that names the business is not used with an empty name.
    const intro = (businessName: string | undefined) =>
      bookingOutcomeContent({ ...args, locale, businessName }).text
    expect(intro(undefined)).not.toBe(intro('Vardenia'))
  })

  it('says in English that the visit was marked as done, without naming anyone', () => {
    const content = bookingOutcomeContent({ ...args, locale: 'en', businessName: undefined })
    expect(content.text).toContain('Your visit has been marked as done.')
  })
})

describe('bookingOutcomeContent', () => {
  const base = {
    name: 'Sami',
    reference: 'ABCD1234',
    start: new Date('2026-09-01T17:00:00Z'),
    end: new Date('2026-09-01T19:00:00Z'),
    partySize: 2,
    locale: 'en' as const,
  }

  it('tells a declined customer that nothing was reserved', () => {
    const mail = bookingOutcomeContent({ ...base, outcome: 'declined' })
    expect(mail.text).toContain('nothing has been reserved')
    expect(mail.subject).not.toContain('confirmed')
  })

  it('does not tell a cancelled customer their booking was never held', () => {
    const mail = bookingOutcomeContent({ ...base, outcome: 'cancelled' })
    expect(mail.text).not.toContain('nothing has been reserved')
  })

  it.each(['confirmed', 'declined', 'cancelled'] as const)(
    'puts the reference in both parts for %s',
    (outcome) => {
      const mail = bookingOutcomeContent({ ...base, outcome })
      expect(mail.text).toContain('ABCD1234')
      expect(mail.html).toContain('ABCD1234')
    },
  )

  it.each(['confirmed', 'declined', 'cancelled'] as const)(
    'writes %s in Arabic without falling back to English',
    (outcome) => {
      const mail = bookingOutcomeContent({ ...base, outcome, locale: 'ar' })
      expect(mail.html).toContain('dir="rtl"')
      expect(/[؀-ۿ]/.test(mail.subject)).toBe(true)
      expect(/[؀-ۿ]/.test(mail.text)).toBe(true)
    },
  )

  it('shows the time in Beirut, not in UTC', () => {
    const mail = bookingOutcomeContent({ ...base, outcome: 'confirmed' })
    expect(mail.text).toContain('20:00')
  })
})

/**
 * The reason a venue gives, which is the difference between a door closing and
 * a suggestion to try another evening.
 *
 * The attribution is the load-bearing part. Every one of these checks that the
 * sentence arrives *and* that it arrives marked as the restaurant's, because an
 * unattributed "we are fully booked" reads as Vardenia's verdict, and a blunt
 * one would read as our rudeness.
 */
describe('a reason from the venue', () => {
  const base = {
    name: 'Sami',
    reference: 'ABCD1234',
    start: new Date('2026-09-01T17:00:00Z'),
    end: new Date('2026-09-01T19:00:00Z'),
    partySize: 2,
    locale: 'en' as const,
  }

  it('reaches the customer in both parts, attributed', () => {
    const mail = bookingOutcomeContent({
      ...base,
      outcome: 'declined',
      reason: 'We are closed that week',
    })

    expect(mail.text).toContain('The business said:')
    expect(mail.text).toContain('We are closed that week')
    expect(mail.html).toContain('The business said:')
    expect(mail.html).toContain('We are closed that week')
  })

  it('is attributed in Arabic too, not left in English', () => {
    const mail = bookingOutcomeContent({
      ...base,
      outcome: 'declined',
      locale: 'ar',
      reason: 'المكان مغلق ذلك الأسبوع',
    })

    expect(mail.text).toContain('قال المكان:')
    expect(mail.text).not.toContain('The business said')
  })

  /**
   * The control. Absent, empty and blank must all read exactly like the message
   * did before this field existed - a venue answering thirty requests at the end
   * of a shift explains none of them, so the silent case is the common one.
   */
  it('leaves no trace when there is none, or only spaces', () => {
    const without = bookingOutcomeContent({ ...base, outcome: 'declined' })
    const empty = bookingOutcomeContent({ ...base, outcome: 'declined', reason: '' })
    const blank = bookingOutcomeContent({ ...base, outcome: 'declined', reason: '   ' })

    expect(without.text).not.toContain('The business said')
    expect(without.html).not.toContain('The business said')
    expect(empty.text).toBe(without.text)
    expect(blank.text).toBe(without.text)
    expect(blank.html).toBe(without.html)
  })

  /**
   * A reason left on a booking the venue then accepts would print "the business
   * said: we are fully booked" underneath "Booking confirmed" - a contradiction
   * we would have written ourselves.
   */
  it('is never printed under good news', () => {
    const mail = bookingOutcomeContent({
      ...base,
      outcome: 'confirmed',
      reason: 'Fully booked',
    })

    expect(mail.text).not.toContain('Fully booked')
    expect(mail.html).not.toContain('Fully booked')
  })

  it('escapes markup, like every other value in these messages', () => {
    const mail = bookingOutcomeContent({
      ...base,
      outcome: 'cancelled',
      reason: '<script>alert(1)</script>',
    })

    expect(mail.html).not.toContain('<script>')
    expect(mail.html).toContain('&lt;script&gt;')
  })
})

/**
 * What the venue is told, which turns on one fact: was the table actually held?
 *
 * A confirmed booking freed a table. A pending one was only ever a request the
 * venue had not answered. Telling them a table is free when they never knew they
 * had lost one is telling them something untrue about their own evening.
 */
describe('venueCancellationContent', () => {
  const base = {
    businessName: 'Le Royal',
    guestName: 'Sami',
    reference: 'ABCD1234',
    start: new Date('2026-09-01T17:00:00Z'),
    partySize: 2,
  }

  it('says a table is free again when the booking was confirmed', () => {
    const mail = venueCancellationContent({ ...base, wasConfirmed: true })
    expect(mail.subject).toContain('Booking cancelled')
    expect(mail.text).toContain('that table is free again')
  })

  it('says only that a request was withdrawn when it never was', () => {
    const mail = venueCancellationContent({ ...base, wasConfirmed: false })
    expect(mail.subject).toContain('withdrawn')
    expect(mail.text).not.toContain('table is free')
    expect(mail.text).toContain('nothing to answer')
  })

  it('carries what the venue needs to find the booking', () => {
    const mail = venueCancellationContent({ ...base, wasConfirmed: true })
    expect(mail.text).toContain('ABCD1234')
    expect(mail.text).toContain('Sami')
    expect(mail.text).toContain('Le Royal')
    // In Beirut, not UTC.
    expect(mail.text).toContain('20:00')
  })

  it('links to the dashboard, since that is where they act on it', () => {
    expect(venueCancellationContent({ ...base, wasConfirmed: true }).text).toContain('/partner')
  })

  it('is written in both languages, because we never asked the venue', () => {
    const mail = venueCancellationContent({ ...base, wasConfirmed: true })
    expect(mail.html).toContain('dir="rtl"')
    expect(/[؀-ۿ]/.test(mail.text)).toBe(true)
  })

  it('renders a booking whose guest record has gone', () => {
    const mail = venueCancellationContent({ ...base, guestName: '', wasConfirmed: true })
    expect(mail.text).toContain('Guest')
  })

  it('does not let a guest name inject markup', () => {
    const mail = venueCancellationContent({
      ...base,
      guestName: '<script>alert(1)</script>',
      wasConfirmed: true,
    })
    expect(mail.html).not.toContain('<script>')
  })
})

/**
 * What the venue is told when a guest books, which turns on one fact: does the
 * venue owe an answer? A request does; an automatic confirmation is only news.
 */
describe('venueRequestContent', () => {
  const base = {
    businessName: 'Le Royal',
    guestName: 'Sami',
    reference: 'ABCD1234',
    start: new Date('2026-09-01T17:00:00Z'),
    end: new Date('2026-09-01T19:00:00Z'),
    partySize: 2,
  }

  it('asks for an answer when the booking is only requested', () => {
    const mail = venueRequestContent({ ...base, confirmed: false })
    expect(mail.subject).toBe('New booking request - ABCD1234')
    expect(mail.text).toContain('accept or decline')
    // Straight to the requests that are waiting.
    expect(mail.text).toContain('/partner?status=pending')
  })

  it('only reports a booking the venue confirmed automatically', () => {
    const mail = venueRequestContent({ ...base, confirmed: true })
    expect(mail.subject).toBe('New booking - ABCD1234')
    expect(mail.text).toContain('confirmed automatically')
    expect(mail.text).not.toContain('accept or decline')
  })

  it('carries what the venue needs, in Beirut time', () => {
    const mail = venueRequestContent({ ...base, confirmed: false })
    expect(mail.text).toContain('ABCD1234')
    expect(mail.text).toContain('Sami')
    expect(mail.text).toContain('Le Royal')
    expect(mail.text).toContain('20:00')
  })

  it('gives a stay its last day and room, and a table neither', () => {
    const table = venueRequestContent({ ...base, confirmed: false })
    expect(table.text).not.toContain('Until:')
    expect(table.text).not.toContain('Room:')

    const stay = venueRequestContent({
      ...base,
      end: new Date('2026-09-04T08:00:00Z'),
      roomType: 'Sea-view suite',
      confirmed: false,
    })
    // A stay shows check-in, check-out and nights (10 December 2026).
    expect(stay.text).toContain('Check-out:')
    expect(stay.text).toContain('Nights: 3')
    expect(stay.text).not.toContain('Until:')
    expect(stay.text).toContain('Room: Sea-view suite')
  })

  it('never gives a restaurant table an end, even one past midnight (PRD §7)', () => {
    const late = {
      ...base,
      start: new Date('2026-09-01T20:00:00Z'), // 23:00 Beirut
      end: new Date('2026-09-01T23:00:00Z'), // 02:00 the next day
    }
    expect(venueRequestContent({ ...late, confirmed: false, restaurant: true }).text).not.toContain(
      'Until',
    )
    // A stay keeps its last day.
    expect(venueRequestContent({ ...late, confirmed: false }).text).toContain('Until:')
  })

  it('is written in both languages, because we never asked the venue', () => {
    const mail = venueRequestContent({ ...base, confirmed: false })
    expect(mail.html).toContain('dir="rtl"')
    expect(/[؀-ۿ]/.test(mail.text)).toBe(true)
  })

  it('does not let a guest name or room inject markup', () => {
    const mail = venueRequestContent({
      ...base,
      guestName: '<script>alert(1)</script>',
      roomType: '<img src=x>',
      confirmed: false,
    })
    expect(mail.html).not.toContain('<script>')
    // The design's own wordmark is an image; the guest's markup is escaped.
    expect(mail.html).not.toContain('<img src=x>')
  })
})

describe('notifyVenueOfBooking', () => {
  const args = {
    businessId: 7,
    businessName: 'Le Royal',
    guestName: 'Sami',
    reference: 'ABCD1234',
    start: new Date('2026-09-01T17:00:00Z'),
    end: new Date('2026-09-01T19:00:00Z'),
    partySize: 2,
    confirmed: false,
  }

  const fakePayload = (owners: { email?: string }[], failFor: string[] = []) => {
    const sent: string[] = []
    const payload = {
      find: vi.fn(async () => ({ docs: owners })),
      sendEmail: vi.fn(async ({ to }: { to: string }) => {
        if (failFor.includes(to)) throw new Error('smtp down')
        sent.push(to)
      }),
    }
    return { payload: payload as unknown as Payload, sent }
  }

  it('emails every partner of the listing', async () => {
    const { payload, sent } = fakePayload([{ email: 'a@venue.lb' }, { email: 'b@venue.lb' }])
    await expect(notifyVenueOfBooking({ payload, ...args })).resolves.toBe(2)
    expect(sent).toEqual(['a@venue.lb', 'b@venue.lb'])
  })

  it('sends nothing, quietly, for a listing the team answers itself', async () => {
    const { payload, sent } = fakePayload([])
    await expect(notifyVenueOfBooking({ payload, ...args })).resolves.toBe(0)
    expect(sent).toEqual([])
  })

  it('keeps going when one address fails, and never throws', async () => {
    const { payload, sent } = fakePayload(
      [{ email: 'a@venue.lb' }, { email: 'b@venue.lb' }],
      ['a@venue.lb'],
    )
    await expect(notifyVenueOfBooking({ payload, ...args })).resolves.toBe(1)
    expect(sent).toEqual(['b@venue.lb'])
    expect(reportError).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ source: 'booking.venue-request' }),
    )
  })
})

/**
 * The quoted total (Task 7): one line when the booking stored a price
 * snapshot, nothing otherwise (restaurants, unpriced stays).
 */
describe('the total, when a price was quoted', () => {
  it('adds one "Total" line to the guest email, in the guest language', () => {
    const en = bookingConfirmationContent({ ...BASE, status: 'confirmed', total: 1234.5 })!
    expect(en.text).toContain('Total: $1,234.50')
    expect(en.html).toContain('$1,234.50')
    const fr = bookingConfirmationContent({
      ...BASE,
      status: 'confirmed',
      locale: 'fr',
      total: 450,
    })!
    expect(fr.text).toContain('Total: $450')
    const ar = bookingConfirmationContent({ ...BASE, status: 'pending', locale: 'ar', total: 450 })!
    expect(ar.text).toMatch(/الإجمالي: \$450/)
  })

  it('shows a total of 0, which is a real price', () => {
    const mail = bookingConfirmationContent({ ...BASE, status: 'confirmed', total: 0 })!
    expect(mail.text).toContain('Total: $0')
  })

  it('adds nothing without a total', () => {
    const mail = bookingConfirmationContent({ ...BASE, status: 'confirmed' })!
    expect(mail.text).not.toContain('Total')
    expect(mail.html).not.toContain('$')
  })

  it('adds the total to the venue email too', () => {
    const base = {
      businessName: 'Beit Douma',
      guestName: 'Sami',
      reference: 'ABCD1234',
      start: new Date('2026-09-01T12:00:00Z'),
      end: new Date('2026-09-03T08:00:00Z'),
      partySize: 2,
      confirmed: false,
    }
    expect(venueRequestContent({ ...base, total: 300 }).text).toContain('Total: $300')
    expect(venueRequestContent(base).text).not.toContain('Total')
  })
})

// 10 December 2026: a guest house owner has 24 hours to answer.
describe('the guest house answer window', () => {
  const VENUE = {
    businessName: 'Aiden Chalets Faraya',
    guestName: 'Sami',
    reference: '7VTXR24B',
    start: BASE.start,
    end: new Date('2027-03-03T09:00:00.000Z'),
    partySize: 4,
    confirmed: false,
  }

  it('tells the guest the owner has 24 hours, on a request only', () => {
    const pending = bookingConfirmationContent({
      ...BASE,
      status: 'pending',
      answerWithinHours: 24,
    })!
    expect(pending.text).toContain('The owner has 24 hours to answer')
    expect(pending.html).toContain('The owner has 24 hours to answer')
    const confirmed = bookingConfirmationContent({
      ...BASE,
      status: 'confirmed',
      answerWithinHours: 24,
    })!
    expect(confirmed.text).not.toContain('24 hours to answer')
  })

  it('says it in Arabic too', () => {
    const ar = bookingConfirmationContent({
      ...BASE,
      locale: 'ar',
      status: 'pending',
      answerWithinHours: 24,
    })!
    expect(ar.text).toContain('لدى المالك 24 ساعة للرد')
  })

  it('leaves restaurant and hotel requests without it', () => {
    const plain = bookingConfirmationContent({ ...BASE, status: 'pending' })!
    expect(plain.text).not.toContain('hours to answer')
  })

  it('asks the owner to answer within 24 hours', () => {
    const owner = venueRequestContent({ ...VENUE, answerWithinHours: 24 })
    expect(owner.text).toContain('Respond before the request deadline')
    expect(venueRequestContent(VENUE).text).not.toContain('Respond before the request deadline')
  })

  it('words the expired email as no answer within 24 hours', () => {
    const late = bookingOutcomeContent({ ...BASE, outcome: 'expired', expiredWindowHours: 24 })
    expect(late.text).toContain('did not answer your request within 24 hours')
    expect(late.text).toContain('You can check availability and ask once more')
    const atStart = bookingOutcomeContent({ ...BASE, outcome: 'expired' })
    expect(atStart.text).toContain('before the response deadline')
  })
})

describe('a guest house stay in the guest email (10 December 2026)', () => {
  const stay = {
    name: 'Rania Hadad',
    reference: 'DBBJTG6N',
    // Monday 21 December 15:00 to Wednesday 23 December 11:00, Beirut (UTC+2).
    start: new Date('2026-12-21T13:00:00Z'),
    end: new Date('2026-12-23T09:00:00Z'),
    partySize: 2,
    locale: 'en' as const,
    total: 440,
    businessName: 'Aiden Chalets Faraya',
  }

  it('names the place in the request and as a row', () => {
    const content = bookingConfirmationContent({ ...stay, status: 'pending' })!
    expect(content.text).toContain('We have passed your request to Aiden Chalets Faraya')
    expect(content.text).not.toContain('to the business')
    expect(content.text).toContain('Place: Aiden Chalets Faraya')
  })

  it('shows check-in and check-out days with their times, and the nights', () => {
    const content = bookingConfirmationContent({ ...stay, status: 'pending' })!
    expect(content.text).toContain('Check-in: Monday 21 December, from 15:00')
    expect(content.text).toContain('Check-out: Wednesday 23 December, by 11:00')
    expect(content.text).toContain('Nights: 2')
    expect(content.text).not.toContain('Until:')
  })

  it('keeps When and Until for a restaurant table, even past midnight', () => {
    const content = bookingConfirmationContent({
      ...stay,
      status: 'pending',
      start: new Date('2026-12-21T20:00:00Z'),
      end: new Date('2026-12-22T00:30:00Z'),
    })!
    expect(content.text).toContain('Until:')
    expect(content.text).not.toContain('Check-in')
  })

  it('falls back to the old sentence without a name', () => {
    const content = bookingConfirmationContent({ ...stay, businessName: '', status: 'pending' })!
    expect(content.text).toContain('to the business')
    expect(content.text).not.toContain('Place:')
  })
})

describe('the answer to a guest house stay (10 December 2026)', () => {
  const answer = {
    name: 'Rania Hadad',
    reference: 'DBBJTG6N',
    start: new Date('2026-12-21T13:00:00Z'),
    end: new Date('2026-12-23T09:00:00Z'),
    partySize: 2,
    locale: 'en' as const,
    businessName: 'Aiden Chalets Faraya',
    total: 440,
  }

  it('names the place when it accepts, with the stay rows and the total', () => {
    const content = bookingOutcomeContent({ ...answer, outcome: 'confirmed' })
    expect(content.text).toContain('Good news - Aiden Chalets Faraya has confirmed your booking')
    expect(content.text).not.toContain('the business')
    expect(content.text).toContain('Place: Aiden Chalets Faraya')
    expect(content.text).toContain('Check-in: Monday 21 December, from 15:00')
    expect(content.text).toContain('Total: $440')
  })

  it('names the place when it declines, without a total', () => {
    const content = bookingOutcomeContent({ ...answer, outcome: 'declined' })
    expect(content.text).toContain('Aiden Chalets Faraya was not able to take this booking')
    const withReason = bookingOutcomeContent({ ...answer, outcome: 'declined', reason: 'Closed' })
    expect(withReason.text).toContain('Aiden Chalets Faraya said: Closed')
    expect(content.text).not.toContain('Total:')
  })

  it('keeps the old sentence without a name', () => {
    const content = bookingOutcomeContent({ ...answer, businessName: '', outcome: 'confirmed' })
    expect(content.text).toContain('the business has confirmed')
  })
})

describe('the owner hears a guest cancelled a stay (10 December 2026)', () => {
  const base = {
    businessName: 'Aiden Chalets Faraya',
    guestName: 'Rania Hadad',
    reference: 'DBBJTG6N',
    start: new Date('2026-12-21T13:00:00Z'),
    end: new Date('2026-12-23T09:00:00Z'),
    partySize: 2,
  }

  it('frees the dates, not a table, with check-in, check-out and nights', () => {
    const mail = venueCancellationContent({ ...base, wasConfirmed: true })
    expect(mail.text).toContain('has been cancelled, so those dates are free again')
    expect(mail.text).not.toContain('table')
    expect(mail.text).toContain('Check-in: Monday 21 December, from 15:00')
    expect(mail.text).toContain('Check-out: Wednesday 23 December, by 11:00')
    expect(mail.text).toContain('Nights: 2')
    expect(mail.text).not.toContain('الطاولة')
    expect(mail.text).toContain('رقم الحجز: DBBJTG6N')
  })

  it('says a withdrawn request needs no answer', () => {
    const mail = venueCancellationContent({ ...base, wasConfirmed: false })
    expect(mail.text).toContain('has been withdrawn. There is nothing to answer')
  })

  it('keeps the table wording for a restaurant sitting', () => {
    const mail = venueCancellationContent({
      ...base,
      start: new Date('2026-12-21T18:00:00Z'),
      end: new Date('2026-12-21T20:00:00Z'),
      wasConfirmed: true,
    })
    expect(mail.text).toContain('that table is free again')
    expect(mail.text).toContain('When:')
  })
})
