import { describe, expect, it } from 'vitest'
import {
  availabilityQuerySchema,
  bookingRequestSchema,
  fieldErrors,
  resetPasswordSchema,
  signupSchema,
  passwordProblem,
} from './booking-request'
import { LOCALE_CODES } from './locales'

/**
 * The shape of a booking request.
 *
 * This decides whether a request is worth asking about - not whether the table
 * is free. Keeping those apart is what lets a form say "that is not an email"
 * and "that table is taken" as different things, instead of one shrug.
 */

const VALID = {
  business: '7',
  start: '2027-03-01T19:00:00.000Z',
  end: '2027-03-01T21:00:00.000Z',
  partySize: 2,
  name: 'Sami Khoury',
  email: 'sami@example.com',
}

/**
 * Notes can hold health information (an allergy, a wheelchair), which Law
 * 81/2018, Article 91 allows only with explicit agreement. A request with notes
 * has to carry the tick, and is refused rather than stored without it.
 */
describe('booking notes and the consent tick', () => {
  it('refuses notes sent without the tick', () => {
    const parsed = bookingRequestSchema.safeParse({ ...VALID, notes: 'Nut allergy' })
    expect(parsed.success).toBe(false)
    if (!parsed.success) expect(fieldErrors(parsed.error)).toHaveProperty('notesConsent')
  })

  it('refuses notes when the tick is false', () => {
    const parsed = bookingRequestSchema.safeParse({
      ...VALID,
      notes: 'Wheelchair',
      notesConsent: false,
    })
    expect(parsed.success).toBe(false)
  })

  it('accepts notes with the tick', () => {
    const parsed = bookingRequestSchema.safeParse({
      ...VALID,
      notes: 'Nut allergy',
      notesConsent: true,
    })
    expect(parsed.success).toBe(true)
  })

  it('needs no tick when there are no notes, or only spaces', () => {
    expect(bookingRequestSchema.safeParse(VALID).success).toBe(true)
    expect(bookingRequestSchema.safeParse({ ...VALID, notes: '   ' }).success).toBe(true)
  })
})

describe('bookingRequestSchema', () => {
  it('accepts a complete request', () => {
    expect(bookingRequestSchema.safeParse(VALID).success).toBe(true)
  })

  it('accepts a numeric business id as well as a string', () => {
    expect(bookingRequestSchema.safeParse({ ...VALID, business: 7 }).success).toBe(true)
  })

  /** A form posts strings. Refusing "2" would mean every caller coercing by hand. */
  it('coerces a party size sent as text', () => {
    const parsed = bookingRequestSchema.parse({ ...VALID, partySize: '4' })
    expect(parsed.partySize).toBe(4)
  })

  it.each([0, -1, 1.5, 501])('refuses a party size of %o', (partySize) => {
    expect(bookingRequestSchema.safeParse({ ...VALID, partySize }).success).toBe(false)
  })

  it('accepts and trims an optional room type', () => {
    const parsed = bookingRequestSchema.parse({ ...VALID, roomType: '  Suite  ' })
    expect(parsed.roomType).toBe('Suite')
    // Absent is fine - a table booking has no room type.
    expect(bookingRequestSchema.parse(VALID).roomType).toBeUndefined()
  })

  it('refuses a room type that is too long', () => {
    expect(bookingRequestSchema.safeParse({ ...VALID, roomType: 'x'.repeat(121) }).success).toBe(
      false,
    )
  })

  /**
   * The address is the key a returning customer is matched on, so `Sami@` and
   * `sami@` have to be the same person or they end up with two records and half
   * their bookings in each.
   */
  it('lowercases and trims the email', () => {
    const parsed = bookingRequestSchema.parse({ ...VALID, email: '  Sami@Example.COM  ' })
    expect(parsed.email).toBe('sami@example.com')
  })

  /**
   * Deliberately loose. Refusing a real address costs a customer who cannot
   * book; letting a typo through costs a confirmation they notice is missing.
   */
  it('accepts addresses a stricter validator would refuse', () => {
    for (const email of ['a+tag@example.com', 'name@sub.domain.co.uk', "o'brien@example.com"]) {
      expect(bookingRequestSchema.safeParse({ ...VALID, email }).success, email).toBe(true)
    }
  })

  it.each(['', 'sami', 'sami@', '@example.com', 'sami@example', 'a b@example.com'])(
    'refuses %o as an email',
    (email) => {
      expect(bookingRequestSchema.safeParse({ ...VALID, email }).success).toBe(false)
    },
  )

  it.each(['', 'not a date', '2027-13-45'])('refuses %o as a start time', (start) => {
    expect(bookingRequestSchema.safeParse({ ...VALID, start }).success).toBe(false)
  })

  /**
   * Not the schema's job. An end before a start is a real booking problem, but
   * it belongs to checkAvailability, which can say "those dates do not make
   * sense" alongside every other reason rather than failing as a bad field.
   */
  it('leaves an end before the start to the availability check', () => {
    const backwards = { ...VALID, start: VALID.end, end: VALID.start }
    expect(bookingRequestSchema.safeParse(backwards).success).toBe(true)
  })

  /**
   * A name is no longer required here, because it is no longer sent. Booking
   * needs a signed-in customer and the server uses the name on the account, so
   * an absent one is the ordinary case rather than an error - and a schema that
   * rejected it would break the form for everybody.
   */
  it('does not require a name, which now comes from the account', () => {
    const withoutName = { ...VALID, name: undefined }
    expect(bookingRequestSchema.safeParse(withoutName).success).toBe(true)
  })

  /** Still rejected when sent and malformed, rather than silently accepted. */
  it('still rejects a name that is too long', () => {
    expect(bookingRequestSchema.safeParse({ ...VALID, name: 'x'.repeat(200) }).success).toBe(false)
  })

  /** Lebanese numbers are written half a dozen ways; a strict regex rejects real ones. */
  it.each(['+961 3 123456', '03123456', '00961 70 111 222', undefined])(
    'accepts %o as a phone',
    (phone) => {
      expect(bookingRequestSchema.safeParse({ ...VALID, phone }).success).toBe(true)
    },
  )

  it('caps notes rather than storing an essay', () => {
    expect(bookingRequestSchema.safeParse({ ...VALID, notes: 'x'.repeat(1001) }).success).toBe(
      false,
    )
    expect(
      bookingRequestSchema.safeParse({ ...VALID, notes: 'Window table', notesConsent: true })
        .success,
    ).toBe(true)
  })

  /**
   * This used to assert that `fr` was refused, when the site had two languages.
   * It then had ten, the booking form sent the page's own, and every booking
   * from eight of them was a 400. The assertion was pinning the outage.
   */
  it.each(LOCALE_CODES)('accepts a booking made in %s', (locale) => {
    expect(bookingRequestSchema.safeParse({ ...VALID, locale }).success).toBe(true)
  })

  it('refuses a language the site does not have', () => {
    expect(bookingRequestSchema.safeParse({ ...VALID, locale: 'de' }).success).toBe(false)
    expect(bookingRequestSchema.safeParse({ ...VALID, locale: 'FR' }).success).toBe(false)
  })

  /** Sign-up had the same two-language enum, and refused the same eight. */
  it.each(LOCALE_CODES)('accepts a sign-up made in %s', (locale) => {
    expect(
      signupSchema.safeParse({
        name: 'Sami Khoury',
        email: 'sami@example.com',
        password: 'correct horse battery',
        locale,
      }).success,
    ).toBe(true)
  })

  /** Extra keys are dropped, so a caller cannot smuggle a status or a reference. */
  it('ignores fields it does not know about', () => {
    const parsed = bookingRequestSchema.parse({
      ...VALID,
      status: 'confirmed',
      reference: 'FORGED01',
      customer: 99,
    })
    expect(parsed).not.toHaveProperty('status')
    expect(parsed).not.toHaveProperty('reference')
    expect(parsed).not.toHaveProperty('customer')
  })
})

describe('availabilityQuerySchema', () => {
  it('accepts what a query string actually contains', () => {
    const parsed = availabilityQuerySchema.safeParse({
      business: '7',
      start: VALID.start,
      end: VALID.end,
      partySize: '2',
    })
    expect(parsed.success).toBe(true)
  })

  it('takes an optional number of children, for a guest house that counts them (Task 6)', () => {
    const base = { business: '7', start: VALID.start, end: VALID.end, partySize: '3' }
    expect(availabilityQuerySchema.parse({ ...base, children: '1' }).children).toBe(1)
    expect(availabilityQuerySchema.parse(base).children).toBeUndefined()
    expect(availabilityQuerySchema.safeParse({ ...base, children: '-1' }).success).toBe(false)
  })

  it('does not ask for the personal details a lookup has no use for', () => {
    const parsed = availabilityQuerySchema.parse({
      business: '7',
      start: VALID.start,
      end: VALID.end,
      partySize: 2,
    })
    expect(parsed).not.toHaveProperty('email')
    expect(parsed).not.toHaveProperty('name')
  })
})

describe('fieldErrors', () => {
  /**
   * One reason per field. A form that says "required" and "too long" about the
   * same empty box reads as broken.
   */
  it('reports the first problem per field, keyed for a form', () => {
    // `name` is optional now, so the two fields that can still both fail on one
    // submission are the ones the form actually collects.
    const result = bookingRequestSchema.safeParse({
      ...VALID,
      partySize: 0,
      notes: 'x'.repeat(2000),
      notesConsent: true,
    })
    expect(result.success).toBe(false)
    if (result.success) return

    const errors = fieldErrors(result.error)
    expect(Object.keys(errors).sort()).toEqual(['notes', 'partySize'])
    expect(typeof errors.partySize).toBe('string')
  })
})

describe('signupSchema', () => {
  const VALID_SIGNUP = {
    name: 'Sami Khoury',
    email: 'sami@example.com',
    password: 'correct horse battery',
  }

  it('accepts a normal sign-up', () => {
    expect(signupSchema.safeParse(VALID_SIGNUP).success).toBe(true)
  })

  /**
   * The same loose email rule as a booking, and it has to stay that way. If the
   * two disagreed, somebody could book as a guest with an address the sign-up
   * form then refuses, and never be able to claim the record holding their
   * bookings.
   */
  it('accepts every address a booking would', () => {
    for (const email of ['a+tag@example.com', 'name@sub.domain.co.uk', "o'brien@example.com"]) {
      expect(signupSchema.safeParse({ ...VALID_SIGNUP, email }).success, email).toBe(true)
      expect(
        bookingRequestSchema.safeParse({
          business: '7',
          start: '2027-03-01T19:00:00.000Z',
          end: '2027-03-01T21:00:00.000Z',
          partySize: 2,
          name: 'Sami',
          email,
        }).success,
        email,
      ).toBe(true)
    }
  })

  it('lowercases the email, so it matches an existing guest record', () => {
    expect(signupSchema.parse({ ...VALID_SIGNUP, email: 'SAMI@Example.com' }).email).toBe(
      'sami@example.com',
    )
  })

  /**
   * Length only. Composition rules push people towards `Password1!`, which is
   * weaker in practice than a long passphrase - which is why the guidelines that
   * used to demand them stopped.
   */
  it('requires length rather than punctuation', () => {
    expect(signupSchema.safeParse({ ...VALID_SIGNUP, password: 'Pw1!' }).success).toBe(false)
    expect(signupSchema.safeParse({ ...VALID_SIGNUP, password: 'a'.repeat(10) }).success).toBe(true)
    expect(
      signupSchema.safeParse({ ...VALID_SIGNUP, password: 'all lowercase words here' }).success,
    ).toBe(true)
  })

  /** Ten spaces is ten characters and no password at all. */
  it('refuses a password of whitespace', () => {
    expect(signupSchema.safeParse({ ...VALID_SIGNUP, password: '          ' }).success).toBe(false)
  })

  /** Nothing here should let a caller grant itself anything. */
  it('ignores fields it does not know about', () => {
    const parsed = signupSchema.parse({ ...VALID_SIGNUP, roles: ['admin'], _verified: true })
    expect(parsed).not.toHaveProperty('roles')
    expect(parsed).not.toHaveProperty('_verified')
  })
})

/**
 * Reset shares the sign-up password rule on purpose. A floor that applies to one
 * and not the other is not a floor: anybody could sign up, immediately reset,
 * and land below it.
 */
describe('resetPasswordSchema', () => {
  const valid = { token: 'a'.repeat(40), password: 'a-long-enough-one' }

  it('accepts a token and a password', () => {
    expect(resetPasswordSchema.safeParse(valid).success).toBe(true)
  })

  it('applies the same password floor as sign-up', () => {
    expect(resetPasswordSchema.safeParse({ ...valid, password: 'short' }).success).toBe(false)
    expect(resetPasswordSchema.safeParse({ ...valid, password: '           ' }).success).toBe(false)
  })

  it('refuses a token too short to be one', () => {
    expect(resetPasswordSchema.safeParse({ ...valid, token: 'abc' }).success).toBe(false)
  })

  /**
   * No email field, and this is the assertion that matters. Accepting one would
   * let a caller aim a valid token at a different account.
   */
  it('ignores an email even when one is sent', () => {
    const parsed = resetPasswordSchema.safeParse({ ...valid, email: 'someone@else.com' })
    expect(parsed.success).toBe(true)
    expect(parsed.success && 'email' in parsed.data).toBe(false)
  })
})

/** The form's id for one booking attempt; see lib/booking-service. */
describe('bookingRequestSchema requestId', () => {
  it('accepts a UUID and a hex id, and leaves it optional', () => {
    expect(
      bookingRequestSchema.safeParse({
        ...VALID,
        requestId: '5d04e05d-6394-4372-96d9-b72e8b3ae9a7',
      }).success,
    ).toBe(true)
    expect(
      bookingRequestSchema.safeParse({ ...VALID, requestId: '0123456789abcdef0123456789abcdef' })
        .success,
    ).toBe(true)
    expect(bookingRequestSchema.safeParse(VALID).success).toBe(true)
  })

  it('refuses an id too short to be unguessable, too long, or with other characters', () => {
    for (const requestId of [
      'abc',
      'x'.repeat(65),
      'not an id; drop table',
      '../../etc/passwd!!',
    ]) {
      expect(bookingRequestSchema.safeParse({ ...VALID, requestId }).success, requestId).toBe(false)
    }
  })
})

describe('passwordProblem', () => {
  it('is the same rule as sign-up, as a plain check', () => {
    expect(passwordProblem('Faraya-2026')).toBeNull()
    expect(passwordProblem('abc')).toBe('must be at least 10 characters')
    expect(passwordProblem('          ')).toBe('must be at least 10 characters')
    expect(passwordProblem(undefined)).not.toBeNull()
  })
})

/**
 * The price is the server's (Task 7). A guest house request may name a
 * package; any price, quote or total the client sends is dropped by the
 * schema, so nothing downstream can read it.
 */
describe('booking requests and prices (Task 7)', () => {
  it('takes an optional package id', () => {
    expect(bookingRequestSchema.parse({ ...VALID, packageId: 'abc123' }).packageId).toBe('abc123')
    expect(bookingRequestSchema.parse(VALID).packageId).toBeUndefined()
    expect(bookingRequestSchema.safeParse({ ...VALID, packageId: 'x'.repeat(65) }).success).toBe(
      false,
    )
  })

  it('strips a forged price, quote or total', () => {
    const parsed = bookingRequestSchema.parse({
      ...VALID,
      price: { total: 1, currency: 'USD', lines: [{ label: 'cheap', amount: 1 }] },
      quote: { ok: true, total: 1 },
      total: 1,
      amount: 1,
    }) as Record<string, unknown>
    for (const key of ['price', 'quote', 'total', 'amount']) {
      expect(parsed, key).not.toHaveProperty(key)
    }
  })

  it('lets an availability query name a package too', () => {
    const base = { business: '7', start: VALID.start, end: VALID.end, partySize: '3' }
    expect(availabilityQuerySchema.parse({ ...base, packageId: 'p1' }).packageId).toBe('p1')
    expect(availabilityQuerySchema.parse(base).packageId).toBeUndefined()
  })
})

/**
 * Nightlife booking (17 December 2026): optional keys for the table type, the
 * extra, the occasion, smoking and the house rules tick. A price is never read.
 */
describe('nightlife booking keys', () => {
  it('accepts them and keeps them', () => {
    const parsed = bookingRequestSchema.safeParse({
      ...VALID,
      packageId: 'pros',
      tableType: 'lounge',
      extraId: 'cake',
      occasion: 'Birthday',
      smoking: true,
      rulesAccepted: true,
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data).toMatchObject({
        packageId: 'pros',
        tableType: 'lounge',
        extraId: 'cake',
        occasion: 'Birthday',
        smoking: true,
        rulesAccepted: true,
      })
    }
  })

  it('still books without them', () => {
    expect(bookingRequestSchema.safeParse(VALID).success).toBe(true)
  })

  it('drops a total or price a client sends', () => {
    const parsed = bookingRequestSchema.safeParse({ ...VALID, total: 1, price: { total: 1 } })
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data).not.toHaveProperty('total')
      expect(parsed.data).not.toHaveProperty('price')
    }
  })

  it('refuses an occasion over 80 characters', () => {
    expect(bookingRequestSchema.safeParse({ ...VALID, occasion: 'x'.repeat(81) }).success).toBe(
      false,
    )
  })
})
