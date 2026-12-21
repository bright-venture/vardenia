import { z } from './zod'
import { LOCALE_CODES } from './locales'

/**
 * What a customer sends to ask for a booking.
 *
 * Lives in core rather than in the web app because the mobile app will post the
 * same shape, and a booking request validated two different ways is a booking
 * request validated once.
 *
 * # This describes the request, not the booking
 *
 * Nothing here decides whether the booking is possible - that is
 * `checkAvailability` and, finally, the database trigger. This only decides
 * whether the request is well-formed enough to be worth asking about. Keeping
 * those separate matters: "your email is not an email" and "that table is taken"
 * are different problems for the person filling in the form, and collapsing them
 * into one validation layer produces the kind of error message that says
 * `invalid_input` and helps nobody.
 */

/** ISO 8601, and a date the far end can actually parse. */
const isoDateTime = z
  .string()
  .min(1, 'required')
  .refine((value) => !Number.isNaN(Date.parse(value)), 'must be an ISO date and time')

/**
 * Deliberately loose, and lowercased.
 *
 * Zod's `.email()` rejects addresses that are legal and in use - anything with a
 * plus sign in some versions, newer TLDs, quoted locals. For a booking form the
 * cost of refusing a real address is a customer who cannot book, against the
 * benefit of catching a typo they will notice anyway when no confirmation
 * arrives. Lowercased because the address is the key a returning customer is
 * matched on, and `Sami@…` and `sami@…` are the same person.
 */
const emailAddress = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'required')
  .max(254, 'too long')
  .refine((value) => {
    const parts = value.split('@')
    if (parts.length !== 2) return false
    const [local, domain] = parts
    if (!local || !domain) return false
    return domain.includes('.') && !/\s/.test(value)
  }, 'must be an email address')

export const bookingRequestSchema = z
  .object({
    /** Which listing. Numeric id as a string or a number, since a form sends text. */
    business: z.union([z.string().min(1), z.number()]),

    start: isoDateTime,
    /**
     * Optional: a restaurant booking's end is worked out by the server from the
     * opening session and the listing's duration rule. Other kinds still need it;
     * the booking service refuses a missing one.
     */
    end: isoDateTime.optional(),

    partySize: z.coerce.number().int().min(1, 'at least one person').max(500, 'too many'),

    /**
     * Of the party, how many are children: hotel bookings (18 November 2026).
     * Adults need adult places in the rooms; children may use the extra ones.
     */
    children: z.coerce.number().int().min(0).max(50).optional(),

    /**
     * Neither is sent any more, and neither is trusted if it is.
     *
     * Booking requires a signed-in customer with a verified address, so the
     * server takes the name and the email from the session and ignores whatever
     * arrives here - see /booking/request. They stay in the schema as optional
     * rather than being deleted so that an older client, or a request replayed
     * from a log, is still parsed rather than rejected with a confusing field
     * error about a field it was right to send.
     *
     * The listing page is prerendered, so the form has no way to know who is
     * reading it and could not fill these in even if they were still wanted.
     */
    name: z.string().trim().max(120, 'too long').optional(),
    email: emailAddress.optional(),

    /**
     * Optional, and not validated as a phone number.
     *
     * Lebanese numbers are written half a dozen ways - +961, 00961, 03, 70 - and a
     * regex strict enough to be useful rejects a third of them. The business rings
     * whatever is written here; a machine never parses it.
     */
    phone: z.string().trim().max(40).optional(),

    /**
     * For a stay, which room or unit type the guest asked for (Standard, Deluxe).
     * Free text here; the booking service keeps it only if it matches one of the
     * listing's configured types, so a stale or crafted value is dropped rather
     * than stored. Absent for a table booking, which has no room type.
     */
    roomType: z.string().trim().max(120, 'too long').optional(),

    /**
     * For a hotel with room types: which rooms, how many, and with which option
     * (17 November 2026). Absent for every other booking. Checked against the
     * hotel's room types and their rooms left on the server.
     */
    rooms: z
      .array(
        z.object({
          roomType: z.coerce.number().int().positive(),
          count: z.coerce.number().int().min(1).max(10),
          option: z.string().trim().max(64).optional(),
        }),
      )
      .max(10)
      .optional(),

    /**
     * For a guest house: which of its packages the guest chose (Task 7). Checked
     * against the listing's active packages on the server; an unknown or
     * inactive one is refused, never priced as the nightly rate instead.
     *
     * There is no price field. The server quotes and stores the price itself,
     * and Zod drops any key not named here, so a price, quote or total sent by
     * a client never reaches the booking service.
     */
    packageId: z.string().trim().min(1).max(64).optional(),

    /**
     * For a restaurant with seating areas (Task 8): which area, by key. Required
     * by the server when the listing has areas, and checked against them; a
     * listing without areas ignores it. See core/seating.
     */
    area: z.string().trim().min(1).max(80).optional(),

    /**
     * For a nightlife venue (17 December 2026): the table type by id, one
     * extra by id (the package is `packageId` above), the occasion, a smoking
     * preference and that the guest read the house rules. All checked against
     * the listing on the server; a price is never sent and never read.
     */
    tableType: z.string().trim().min(1).max(80).optional(),
    extraId: z.string().trim().min(1).max(80).optional(),
    occasion: z.string().trim().max(80, 'too long').optional(),
    smoking: z.boolean().optional(),
    rulesAccepted: z.boolean().optional(),

    /** What the customer wants us to pass on: a dietary need, an anniversary. */
    notes: z.string().trim().max(1000, 'too long').optional(),

    /**
     * The guest's explicit agreement to the notes being used, which notes need.
     *
     * The field invites "a dietary need, a wheelchair", which is health
     * information, and Lebanese Law No. 81 of 2018, Article 91 forbids
     * collecting it unless the person "has explicitly agreed". So the form shows
     * an unticked box under the notes, and a request with notes but without the
     * tick is refused below rather than stored. The box is the only way to set
     * this: the form never sends `true` on its own.
     *
     * Not stored separately: notes are only ever saved with it, so a booking that
     * has notes is a booking whose guest agreed.
     */
    notesConsent: z.boolean().optional(),

    /** Which language to write the confirmation in. */
    locale: z.enum(LOCALE_CODES).optional(),

    /**
     * One booking attempt, chosen by the form and sent again on a retry.
     *
     * On a weak connection the booking can be made while the answer never reaches
     * the phone, and the guest presses "book" again. With the same id, the second
     * request returns the booking the first one made instead of making another.
     * Optional, so an older form still books.
     */
    requestId: z
      .string()
      .trim()
      .min(16, 'too short')
      .max(64, 'too long')
      .regex(/^[A-Za-z0-9-]+$/, 'letters, digits and dashes only')
      .optional(),
  })
  .superRefine((request, ctx) => {
    // Notes without the tick are refused, never quietly dropped: a guest who
    // wrote "nut allergy" must not believe the place was told. See notesConsent.
    if (request.notes && request.notesConsent !== true) {
      ctx.addIssue({
        code: 'custom',
        path: ['notesConsent'],
        message: 'tick the box to send your notes, or leave them blank',
      })
    }
  })

export type BookingRequest = z.infer<typeof bookingRequestSchema>

/** Query form of the same thing, for a read-only availability check. */
export const availabilityQuerySchema = z.object({
  business: z.union([z.string().min(1), z.number()]),
  start: isoDateTime,
  end: isoDateTime,
  partySize: z.coerce.number().int().min(1).max(500),
  /** Of the party, how many are children: a guest house may not count them (Task 6). */
  children: z.coerce.number().int().min(0).max(50).optional(),
  /** A guest house package to quote (Task 7). */
  packageId: z.string().trim().min(1).max(64).optional(),
  /** A restaurant seating area to judge (Task 8); without it, every area is answered. */
  area: z.string().trim().min(1).max(80).optional(),
})

export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>

/**
 * The password rule, in one place.
 *
 * Length and nothing else. Composition rules - a digit, a symbol, a capital -
 * push people towards `Password1!` and are weaker in practice than a long
 * passphrase, which is why every current guideline dropped them.
 *
 * Shared between sign-up and reset because a floor that applies to one and not
 * the other is not a floor: anybody could sign up, immediately reset, and land
 * below it.
 */
/**
 * The password rule for every account: customers, partners and the team
 * (20 November 2026). Used by the site's forms and, on the server, by
 * hooks/enforcePasswordRule and the built-in reset guard, so no path can set a
 * password that breaks it.
 */
export const accountPassword = z
  .string()
  .min(10, 'must be at least 10 characters')
  .max(200, 'too long')
  // A password of only spaces satisfies a length check and nothing else.
  .refine((value) => value.trim().length >= 10, 'must be at least 10 characters')

/** The same rule as a plain check: null when the password is fine, else why not. */
export function passwordProblem(value: unknown): string | null {
  const result = accountPassword.safeParse(value)
  return result.success ? null : (result.error.issues[0]?.message ?? 'is not allowed')
}

/**
 * Opening an account from the site.
 *
 * Reuses the same loose email rule as a booking, deliberately: the two have to
 * agree, or somebody books as a guest with an address the sign-up form then
 * refuses and they can never claim the record.
 */
export const signupSchema = z.object({
  name: z.string().trim().min(1, 'required').max(120, 'too long'),
  email: emailAddress,
  password: accountPassword,
  phone: z.string().trim().max(40).optional(),
  locale: z.enum(LOCALE_CODES).optional(),
})

export type Signup = z.infer<typeof signupSchema>

/**
 * Choosing a password from a link in an email.
 *
 * No email field, and that is the point: the address is whichever one the token
 * was issued to. Accepting an address here would let a caller aim a valid token
 * at a different account.
 *
 * The token is only checked for being present and plausible. Whether it is real,
 * unexpired and unused is a database question, and the answer belongs to Payload
 * rather than to a regex.
 */
export const resetPasswordSchema = z.object({
  token: z.string().trim().min(20, 'required').max(200, 'too long'),
  password: accountPassword,
})

export type ResetPassword = z.infer<typeof resetPasswordSchema>

/**
 * First error per field, in the shape a form can render.
 *
 * Zod's own flatten is close, but returns arrays: a field with two problems
 * shows both, and a form that says "required" and "too long" about the same
 * empty box reads as broken. One reason per field is what a person can act on.
 */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_'
    if (!(key in out)) out[key] = issue.message
  }
  return out
}
