import type { CollectionBeforeValidateHook, PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import { APIError } from 'payload'
import {
  billChangeOf,
  canActorTransition,
  canHaveRoomTypes,
  canTakeBookings,
  canTransition,
  cancelClosesAtStart,
  customerMayCancel,
  isNightlifeListing,
  isRestaurantListing,
  isRetrospective,
  ownerVisitMoves,
  splitParty,
  OCCUPYING_STATUSES,
  resolveSeatingArea,
  cancelNoticeFor,
  cancelNoticeWording,
  seatingAreasOf,
  type BookingActor,
  type BookingStatus,
  type DurationMode,
} from '@vardenia/core'
import { isUsableInterval } from '@vardenia/core/booking'
import { checkAvailability, unavailableMessage, type ExistingBooking } from '../lib/availability'
import { closedPeriods } from '../lib/booking-service'
import { checkRoomRequest } from '../lib/room-availability'
import { roomBookingsFor, roomTypesFor } from '../lib/room-booking'
import {
  CLEANING_QUERY_MARGIN_MS,
  checkStayRequest,
  isWholeProperty,
  stayConfigOf,
} from '../lib/stay-booking'
import { transactionDb } from '../lib/transaction-db'
import { lockBookingSlots } from '../lib/booking-lock'
import { checkSeatingRequest } from '../lib/seating-booking'
import { checkRestaurantRequest, restaurantBookingInterval } from '../lib/restaurant-booking'
import { DuplicateBookingError, findRecentTwin } from '../lib/duplicate-booking'
import { cancelNoticeRefusal } from '../lib/cancel-notice'

/**
 * Which collection a session came from, as a role.
 *
 * The two defaults go opposite ways, and the difference is the whole point:
 *
 *  - **An unrecognised collection** is a customer, the least privileged of the
 *    three. A new auth collection must not arrive with staff powers because
 *    somebody forgot to add it here.
 *  - **No user at all** is staff. On an update that state is unreachable from
 *    outside: `updateBookings` returns false without a user, so nothing
 *    anonymous ever reaches this hook. What does reach it is a local API call
 *    with `overrideAccess: true` - a seed, a migration, a support script - and
 *    those are us.
 *
 * The first version collapsed both into "customer", which refused a system write
 * with a message about what customers may do. Nothing in the app hit it today,
 * because the only `overrideAccess` write is a create and this check runs on
 * update; it was found by a probe doing exactly what a support script would.
 */
const actorFor = (collection: string | undefined): BookingActor => {
  if (collection === undefined) return 'staff'
  if (collection === 'users') return 'staff'
  if (collection === 'business-users') return 'owner'
  return 'customer'
}

/** core `ownerVisitMoves` for a stored booking, read with its listing. */
async function ownerMovesFor(
  payload: PayloadRequest['payload'],
  req: PayloadRequest,
  booking: { business?: unknown; rooms?: unknown; start?: unknown },
) {
  const id = idOf(booking.business)
  if (id === null) return null
  const listing = await payload.findByID({
    collection: 'businesses',
    id,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
    req,
  })
  return ownerVisitMoves(
    {
      subcategories: (listing as { subcategories?: string[] | null } | null)?.subcategories,
      roomBooking: Array.isArray(booking.rooms) && booking.rooms.length > 0,
      start: asDate(booking.start) ?? new Date(Number.NaN),
    },
    new Date(),
  )
}

/**
 * The rules a booking has to satisfy, wherever it is written from.
 *
 * This runs for the admin panel, the REST API and any future public endpoint,
 * because a `beforeValidate` hook is not something a caller can skip. That is
 * the point: an invariant enforced only in the booking form is an invariant that
 * holds until the first person uses the API.
 *
 * # What this does not do
 *
 * It does not make capacity safe. Two requests for the last table both read the
 * same "one taken, capacity two" and both pass, because neither has been written
 * yet - a check and an insert are separate statements and nothing here can join
 * them. The guarantee is a trigger in the database, added in the same migration
 * as this collection. This exists so the customer gets "fully booked at that
 * time" instead of a constraint violation.
 */

const idOf = (value: unknown): string | number | null => {
  if (typeof value === 'string' || typeof value === 'number') return value
  const id = (value as { id?: unknown } | null)?.id
  return typeof id === 'string' || typeof id === 'number' ? id : null
}

const asDate = (value: unknown): Date | null => {
  if (value instanceof Date) return value
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }
  return null
}

/**
 * Whether a request's price differs from the stored snapshot: its total,
 * currency, night count or any line's amount. A body that repeats the stored
 * values, or sends nothing, is not a change.
 */
function priceChangeAsked(asked: unknown, stored: unknown): boolean {
  if (asked === undefined || asked === null || typeof asked !== 'object') return false
  const want = asked as Record<string, unknown>
  const have = (stored ?? {}) as Record<string, unknown>
  for (const key of ['total', 'currency', 'nights'] as const) {
    if (want[key] === undefined || want[key] === null || want[key] === '') continue
    if (String(want[key]) !== String(have[key] ?? '')) return true
  }
  if (Array.isArray(want.lines)) {
    const lines = (Array.isArray(have.lines) ? have.lines : []) as { amount?: unknown }[]
    const sent = want.lines as { amount?: unknown }[]
    if (sent.length !== lines.length) return true
    if (sent.some((line, i) => String(line?.amount ?? '') !== String(lines[i]?.amount ?? ''))) {
      return true
    }
  }
  return false
}

/** Whether an update changes when the booking is, where it sits, or how many it seats. */
function movesSlot(data: Record<string, unknown>, before: Record<string, unknown>): boolean {
  const time = (value: unknown) => asDate(value)?.getTime() ?? null
  if (data.start !== undefined && time(data.start) !== time(before.start)) return true
  if (data.end !== undefined && time(data.end) !== time(before.end)) return true
  // A restaurant seating area (Task 8) is a capacity of its own.
  if (data.area !== undefined && (data.area ?? null) !== (before.area ?? null)) return true
  if (data.areaId !== undefined && (data.areaId ?? null) !== (before.areaId ?? null)) return true
  return data.partySize !== undefined && Number(data.partySize) !== Number(before.partySize)
}

export const guardBookingWrite: CollectionBeforeValidateHook = async ({
  data,
  req,
  operation,
  originalDoc,
  context,
}) => {
  if (!data) return data

  const { payload, user } = req

  /**
   * The price snapshot (Task 7) is the booking service's alone: it flags its
   * own create in the server-only context. Any other create - staff in the
   * admin or by REST, a script - has the field dropped. Every update - a
   * guest, a venue or staff, by PATCH, the admin or a script - gets the
   * stored snapshot back (a copy, the same thing Payload writes for a field
   * an update leaves out), so it never drifts and is never recomputed, not
   * even when staff move the dates. Field access refuses it through the API
   * as well (collections/Bookings).
   */
  if (operation === 'update') {
    const stored = (originalDoc as { price?: unknown } | undefined)?.price
    if (stored !== undefined && stored !== null) data.price = structuredClone(stored)
    else delete data.price
  } else if (context?.priceSnapshot !== true) {
    delete data.price
  }

  /**
   * How many rooms a hotel booking holds, kept in step with its lines on
   * every write that sends them. The database reads it before the lines exist
   * (see the roomCount field on Bookings).
   */
  if (Array.isArray(data.rooms)) {
    data.roomCount = (data.rooms as { count?: unknown }[]).reduce(
      (sum, line) => sum + Math.max(0, Math.floor(Number(line?.count ?? 0)) || 0),
      0,
    )
  }

  /**
   * Children are part of the party, and at least one guest is an adult: the
   * same split the booking service makes (core splitParty), so a direct write
   * cannot store 5 children in a party of 2. Clamped rather than refused, as
   * the service does. Applied whenever a write sets either number.
   */
  if (data.children !== undefined || data.partySize !== undefined) {
    const party = Number(data.partySize ?? originalDoc?.partySize)
    if (Number.isFinite(party) && party >= 1) {
      data.children = splitParty(
        party,
        Number(data.children ?? originalDoc?.children ?? 0) || 0,
      ).children
    }
  }

  // -------------------------------------------------------------------------
  // Things that never change once a booking exists
  // -------------------------------------------------------------------------
  if (operation === 'update' && originalDoc) {
    const movedBusiness =
      data.business !== undefined && idOf(data.business) !== idOf(originalDoc.business)
    const movedCustomer =
      data.customer !== undefined && idOf(data.customer) !== idOf(originalDoc.customer)

    /**
     * Reassigning either would carry the booking's history with it - a booking
     * made against one restaurant appearing in another's list, or under a
     * customer who never made it. A change of either is a new booking.
     */
    if (movedBusiness) {
      throw new APIError('A booking cannot be moved to a different business.', 400)
    }
    if (movedCustomer) {
      throw new APIError('A booking cannot be reassigned to a different customer.', 400)
    }

    const from = originalDoc.status as BookingStatus
    const to = (data.status ?? from) as BookingStatus

    // The automatic decline is only for a request nobody answered. If the venue
    // answered a moment ago, it must not undo that (see lib/booking-expiry).
    if (context?.autoDeclined === true && from !== 'pending') {
      throw new APIError(
        'This request has been answered, so it is not declined automatically.',
        409,
      )
    }

    if (!canTransition(from, to)) {
      throw new APIError(
        `A booking cannot go from ${from} to ${to}. Make a new booking instead.`,
        400,
      )
    }

    /**
     * Two changes at the same moment: the venue accepts while the guest cancels.
     * Both read "pending", both pass the checks above, and whichever wrote last
     * used to win silently - the guest told "cancelled", the booking left
     * "confirmed". So a status change locks the booking's row for the rest of
     * this save and reads its status again. The second save waits for the first
     * to finish, sees the status it left, and is refused instead of undoing it.
     */
    if (to !== from) {
      const now = await lockedStatus(req, (originalDoc as { id?: unknown }).id)
      if (now !== null && now !== from) {
        throw new APIError(
          `This booking was changed a moment ago and is now ${now.replace('-', ' ')}. Reload to see it.`,
          409,
        )
      }
    }

    /**
     * Legal is not the same as permitted, and for a while only the first was
     * checked. `pending -> confirmed` is a legal move, `updateBookings` lets a
     * customer update their own booking, and nothing put those together - so a
     * customer could confirm a booking the business had not accepted. Verified
     * by doing it before it was fixed.
     *
     * Every request now waits for the venue (auto-confirm was removed): the
     * venue always gets to answer first. See canActorTransition in packages/core.
     */
    /**
     * Completing a visit is not something an owner does. It happens three ways:
     * the guest's scan (`context.visitConfirmed`, set only by Task 4's scan
     * service), the system (`context.autoCompleted`, set by two callers:
     * lib/statements.ts, the 7-day rule, where a bill may be absent, and
     * Task 7's job, 24 hours after the bill is entered), or staff. Both flags
     * live in the server-side context, which no request body can set. The
     * services that use them check the bill themselves; the guard does not.
     *
     * With no user at all `actorFor` says staff, which is right for a seed or a
     * support script but would let any server code complete a booking by
     * forgetting to say why. So a move to `completed` with no user and no flag
     * is refused; with a flag it goes through whoever (or nobody) is signed in.
     */
    const systemCompletes =
      (context?.visitConfirmed === true || context?.autoCompleted === true) &&
      from === 'confirmed' &&
      to === 'completed'
    const noUser = !user
    if (to === 'completed' && from !== 'completed' && noUser && !systemCompletes) {
      throw new APIError('A visit is completed by the guest scanning the code, not directly.', 403)
    }

    const actor = systemCompletes ? 'staff' : actorFor(user?.collection)

    if (!systemCompletes && !canActorTransition(actor, from, to)) {
      throw new APIError(`You cannot change a booking to ${to}.`, 403)
    }

    /**
     * A change to the price or the dates, asked for by someone who may not make
     * it, is refused with a message (QA CORE-H5, H9, X5). Field access already
     * keeps the stored values - Payload drops a field the caller may not update
     * before this hook runs - but it does so without a word, and the refusal
     * came back to the caller as a server error. `req.data` is the request as
     * sent, so what the caller asked for can be compared with what is stored.
     * Only a value that differs is refused: the admin form posts the whole
     * document back, price and dates included, unchanged.
     */
    const asked = (req as { data?: Record<string, unknown> }).data
    if (asked && typeof asked === 'object') {
      if (priceChangeAsked(asked.price, (originalDoc as { price?: unknown }).price)) {
        throw new APIError('The price is set when the booking is made and cannot be edited.', 403)
      }
      const staffMoves = actor === 'staff'
      const moved = (field: 'start' | 'end') =>
        asked[field] !== undefined &&
        asDate(asked[field])?.getTime() !== asDate(originalDoc[field])?.getTime()
      if (!staffMoves && (moved('start') || moved('end'))) {
        throw new APIError(
          'The date of a booking cannot be changed. Cancel it and make a new booking.',
          403,
        )
      }
    }

    /**
     * The bill. An owner may enter or correct `amount` only on a confirmed
     * booking whose end has passed, and only to a real figure; once the booking
     * is completed the amount is locked and only staff change it. Field access
     * sees only the stored status, so a PATCH that completes and changes the
     * amount in one request is caught above, by the status rule.
     */
    /**
     * What the caller asked the amount to be. Over REST, field access drops an
     * amount the caller may not update and Payload refills it from the stored
     * document, so `data.amount` can show the stored figure while the request
     * said otherwise; `req.data` is what was sent, so it wins when it carries
     * the field (as for the price and dates above).
     */
    const askedAmount =
      asked && typeof asked === 'object' && 'amount' in asked
        ? (asked as { amount?: unknown }).amount
        : data.amount
    const storedBill = Number((originalDoc as { amount?: unknown }).amount)

    /**
     * A bill cannot be taken back by an owner: clearing a stored amount would
     * also clear `amountEnteredAt` and re-open the way to a no-show. Staff may.
     */
    if (
      actor === 'owner' &&
      (askedAmount === null || askedAmount === '' || data.amount === null || data.amount === '') &&
      Number.isFinite(storedBill) &&
      storedBill > 0
    ) {
      throw new APIError(
        'A bill has been entered for this visit, so it cannot be removed. Ask the team if the bill is wrong.',
        403,
      )
    }

    if (actor === 'owner' && askedAmount !== undefined && askedAmount !== null) {
      const stored = (originalDoc as { amount?: unknown }).amount
      if (Number(askedAmount) !== Number(stored ?? NaN)) {
        if (to !== from) {
          throw new APIError('The bill is entered on its own, without changing the status.', 400)
        }
        if (from === 'completed') {
          throw new APIError('The amount is locked once the visit is completed.', 403)
        }
        if (from !== 'confirmed') {
          throw new APIError('A bill can only be entered on a confirmed booking.', 400)
        }
        /*
         * From the start, not the end (decided 10 December 2026, every service):
         * guests often pay and leave before the booked end, a hotel guest before
         * check-out, and the scan has to happen while they are still there. The
         * guest's 24 h window to report a problem is the check on a false bill.
         */
        const start = new Date(String((data.start ?? originalDoc.start) as string)).getTime()
        if (Number.isFinite(start) && start > Date.now()) {
          throw new APIError('This booking has not started yet, so a bill cannot be entered.', 400)
        }
        const amount = Number(askedAmount)
        if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
          throw new APIError('Enter an amount greater than 0 and at most 1,000,000.', 400)
        }
      }
    }

    /**
     * A nightlife package was priced when it was booked. The venue may bill
     * another figure (22 December 2026), but says why: the guest is shown the
     * reason and the team can list those bills. Checked on what the save leaves,
     * so the reason cannot be cleared later either. A bill at the booked price
     * keeps no reason, and only "other" keeps a note.
     */
    const pick = (key: string) =>
      data[key] !== undefined ? data[key] : (originalDoc as Record<string, unknown>)[key]
    const change = billChangeOf({
      ...originalDoc,
      amount: pick('amount'),
      billChangeReason: pick('billChangeReason'),
      billChangeNote: pick('billChangeNote'),
    } as Parameters<typeof billChangeOf>[0])
    const sentBody = asked && typeof asked === 'object' ? asked : data
    const touchesBill = ['amount', 'billChangeReason', 'billChangeNote'].some((k) => k in sentBody)
    if (actor === 'owner' && change && touchesBill) {
      if (!change.reason) {
        throw new APIError(
          `This was booked at ${change.booked}. Say why the bill is different.`,
          400,
        )
      }
      if (change.reason === 'other' && !change.note) {
        throw new APIError('Write a short note saying what changed.', 400)
      }
    }
    if (!change?.reason && pick('billChangeReason')) data.billChangeReason = null
    if (change?.reason !== 'other' && pick('billChangeNote')) data.billChangeNote = null

    /**
     * A bill means the guest came. Once the stored amount is above zero an owner
     * cannot call the visit a no-show: entering a bill and then marking a
     * no-show would let a venue dodge the commission. Compared with the STORED
     * amount, so it holds whether or not the same PATCH carries one (an amount
     * sent with a no-show is already refused above). Staff are exempt.
     */
    if (actor === 'owner' && to === 'no-show' && from !== to) {
      const storedAmount = Number((originalDoc as { amount?: unknown }).amount)
      if (Number.isFinite(storedAmount) && storedAmount > 0) {
        throw new APIError(
          'A bill has been entered for this visit, so it cannot be marked as not attended. Ask the team if the bill is wrong.',
          403,
        )
      }
    }

    /**
     * The same for calling off a confirmed booking once a bill exists: the guest
     * is being asked to scan, and a cancel would void the visit (and the
     * commission) from under them. Cancelling with no bill stays allowed, as does
     * everything for staff.
     */
    if (actor === 'owner' && from === 'confirmed' && to === 'cancelled') {
      const storedAmount = Number((originalDoc as { amount?: unknown }).amount)
      if (Number.isFinite(storedAmount) && storedAmount > 0) {
        throw new APIError(
          'A bill has been entered for this visit, so it cannot be cancelled. Ask the team if the bill is wrong.',
          403,
        )
      }
    }

    /**
     * For a table (restaurant or nightlife), cancelling closes when the booking
     * starts and "Did not arrive" opens (core ownerVisitMoves, 23 December 2026). The dashboard
     * hides the buttons by the same rule. Null elsewhere.
     */
    const ownerMoves =
      actor === 'owner' && from === 'confirmed' && (to === 'cancelled' || to === 'no-show')
        ? await ownerMovesFor(payload, req, originalDoc)
        : null
    if (ownerMoves && to === 'cancelled' && !ownerMoves.mayCancel) {
      throw new APIError(
        'This booking has started, so it can no longer be cancelled. Enter the bill, or mark that the guest did not arrive.',
        403,
      )
    }
    if (ownerMoves && to === 'no-show' && !ownerMoves.mayMarkNoShow) {
      throw new APIError(
        'This booking has not started yet, so the guest cannot be marked as not arriving.',
        400,
      )
    }

    /**
     * An outcome cannot be recorded before the thing it is an outcome of.
     *
     * The partner dashboard stopped offering "Mark as done" and "Did not arrive"
     * on a booking still in the future, and this is the same rule on the server
     * so the two cannot drift. Without it the buttons are a suggestion: a PATCH
     * to /api/bookings/:id would still write a no-show against a customer whose
     * table is next Monday.
     *
     * Staff are exempt. They enter bookings that were agreed on the phone and
     * correct records after the fact, and the end time on a row somebody is
     * repairing is not evidence of anything.
     */
    if (actor !== 'staff' && !ownerMoves && isRetrospective(to) && !isRetrospective(from)) {
      const end = new Date(String((data.end ?? originalDoc.end) as string)).getTime()

      if (Number.isFinite(end) && end > Date.now()) {
        throw new APIError(
          'This booking has not happened yet, so it cannot be marked as done or as a no-show.',
          400,
        )
      }
    }

    /**
     * Staff are exempt from the end-time rule above, because the end on a row
     * somebody is repairing proves nothing. They are not exempt from this one:
     * a booking that has not even started cannot be marked done or a no-show,
     * by anyone (QA CORE-B6 - an admin save could complete a future booking).
     * A booking already completed or no-show is untouched: this only guards
     * the move into an outcome. Staff still need no amount; the guest's own
     * figure covers the bookings they close out.
     */
    if (actor === 'staff' && isRetrospective(to) && !isRetrospective(from)) {
      const begins = new Date(String((data.start ?? originalDoc.start) as string)).getTime()

      if (Number.isFinite(begins) && begins > Date.now()) {
        throw new APIError(
          'This booking has not started yet, so it cannot be marked as done or as a no-show.',
          400,
        )
      }
    }

    /**
     * And the mirror of it: a customer cannot call off a sitting that is over.
     *
     * The account page was offering "Cancel this booking" on a confirmed table
     * from the week before, because the button asked only what the status was
     * and never what the time was. Fixing the button alone would leave the same
     * PATCH available to anyone who sent it by hand, so the rule lives here too.
     *
     * Only the customer. An owner voiding a booking after the fact is a venue
     * correcting its own record, and staff are exempt from the timing rules
     * above for the same reason.
     */
    if (actor === 'customer' && to === 'cancelled' && from !== 'cancelled') {
      const end = new Date(String((data.end ?? originalDoc.end) as string)).getTime()

      if (Number.isFinite(end) && end <= Date.now()) {
        throw new APIError(
          'This booking has already happened, so it can no longer be cancelled.',
          400,
        )
      }
    }

    /**
     * The cancellation notice (Task 7, B10; Task 12b): a guest cannot cancel
     * an accepted booking at a restaurant, hotel or guest house inside the
     * last `cancellationNoticeHours` before its start (check-in, for a stay),
     * nor after the start (core customerMayCancel). Pending requests
     * are not limited, so only `confirmed` is looked at, and only the
     * customer: owners and staff never are.
     *
     * The notice is the listing's value now, read here on every cancel, never
     * a copy stored with the booking. The times are the stored booking's, not
     * the request's, so nothing sent can move the cut-off. Any other kind of
     * place has no notice (core cancelNoticeFor). A table without one
     * closes at its start (core cancelClosesAtStart). A listing that is gone has none
     * either; a failed read throws, so the cancel is refused rather than let
     * through unchecked. The account page hides the button by the same rule;
     * this is the rule itself.
     */
    if (actor === 'customer' && to === 'cancelled' && from === 'confirmed') {
      const businessId = idOf(originalDoc.business)
      const listing =
        businessId === null
          ? null
          : await payload.findByID({
              collection: 'businesses',
              id: businessId,
              depth: 0,
              overrideAccess: true,
              disableErrors: true,
              req,
            })
      const rooms = (originalDoc as { rooms?: unknown }).rooms
      const subcategories = (listing as { subcategories?: string[] | null } | null)?.subcategories
      const noticeHours = listing
        ? cancelNoticeFor({
            subcategories,
            noticeHours: (listing as { booking?: { cancellationNoticeHours?: unknown } | null })
              .booking?.cancellationNoticeHours,
          })
        : null

      const kind = { subcategories, roomBooking: Array.isArray(rooms) && rooms.length > 0 }
      const closesAtStart = cancelClosesAtStart(kind)

      if (
        (noticeHours !== null || closesAtStart) &&
        !customerMayCancel({
          status: from,
          start: asDate(originalDoc.start) ?? new Date(Number.NaN),
          end: asDate(originalDoc.end) ?? new Date(Number.NaN),
          noticeHours,
          closesAtStart,
          now: new Date(),
        })
      ) {
        const wording = cancelNoticeWording(kind)
        if (noticeHours === null) {
          throw new APIError(
            'This booking has started, so it can no longer be cancelled online. Please call the place.',
            403,
            { code: 'cancel-started', wording },
          )
        }
        throw new APIError(
          cancelNoticeRefusal(noticeHours, (originalDoc as { locale?: unknown }).locale, wording),
          403,
          { code: 'cancel-notice', hours: noticeHours, wording },
        )
      }
    }
  }

  // -------------------------------------------------------------------------
  // A customer may only ever book for themselves
  // -------------------------------------------------------------------------
  if (user?.collection === 'customers') {
    // Set rather than validated: trusting a customer-supplied `customer` field
    // is how one person ends up with another's reservation.
    data.customer = user.id
  }

  // -------------------------------------------------------------------------
  // Availability: on create, and when staff move an existing booking
  // -------------------------------------------------------------------------
  /**
   * A booking moved to another night, or grown to a bigger party, has to fit
   * as much as a new one does. It used to be checked on create only, so staff
   * editing the dates of a confirmed booking could put two parties on one
   * table without a word. Only staff reach this: for a guest or a venue the
   * dates and party size are not writable at all (see the Bookings fields).
   *
   * A booking that has already happened, or was called off, keeps its dates:
   * they are what a fee statement and a no-show dispute are argued from.
   */
  let self: string | number | null = null

  if (operation === 'update') {
    if (!originalDoc || actorFor(user?.collection) !== 'staff' || !movesSlot(data, originalDoc)) {
      return data
    }
    const status = (data.status ?? originalDoc.status) as BookingStatus
    if (!(OCCUPYING_STATUSES as readonly string[]).includes(status)) {
      throw new APIError(
        `This booking is ${status.replace('-', ' ')}, so its date and party size can no longer change.`,
        400,
      )
    }
    self = (originalDoc as { id: string | number }).id
  } else if (operation !== 'create') {
    return data
  }

  const businessId = idOf(data.business ?? originalDoc?.business)
  if (businessId === null) return data

  const start = asDate(data.start ?? originalDoc?.start)
  let end = asDate(data.end ?? originalDoc?.end)
  // A new restaurant booking may arrive without an end: it is worked out below.
  if (!start || (!end && operation !== 'create')) return data

  const business = await payload
    .findByID({ collection: 'businesses', id: businessId, depth: 0, overrideAccess: true })
    .catch(() => null)

  if (!business) {
    throw new APIError('That business does not exist.', 400)
  }

  /**
   * Pools, cafes, festivals, historic sites, gyms and malls are
   * listed, never booked. The admin refuses to switch booking on for them, but
   * that is one form; a listing moved to Cafes after booking was switched on, or
   * any path that skips the form, would otherwise still take a table. New
   * bookings only: one already made stays where it is. See core/taxonomy.
   */
  if (
    operation === 'create' &&
    !canTakeBookings((business as { subcategories?: string[] | null }).subcategories ?? [])
  ) {
    throw new APIError('This place is listed only and does not take bookings.', 400)
  }

  const rules = (business as { booking?: unknown }).booking as
    Parameters<typeof checkAvailability>[0]['rules'] | undefined

  const hours = (business as { openingHours?: unknown }).openingHours as
    Parameters<typeof checkAvailability>[0]['hours'] | undefined

  /**
   * A hotel booking with room lines is counted against its room types, night
   * by night, not against the listing's single capacity (17 November 2026).
   */
  const roomLines = (
    (Array.isArray(data.rooms) ? data.rooms : originalDoc?.rooms) as
      { roomType?: unknown; count?: unknown; optionId?: unknown }[] | undefined
  )?.flatMap((line) => {
    const roomType = Number(idOf(line?.roomType))
    const count = Number(line?.count ?? 0)
    return Number.isFinite(roomType) && count > 0
      ? [{ roomType, count, option: typeof line.optionId === 'string' ? line.optionId : null }]
      : []
  })

  /**
   * A restaurant table (Task 4, 4 December 2026, lib/restaurant-booking): no
   * capacity, and the end is the server's - two hours, or to the session's
   * close, by the listing's `durationMode`. On create it is set here for
   * everyone but staff, so a crafted end cannot hold a table all night (the
   * booking service sends the same value). Staff entering a booking agreed on
   * the phone keep an end they typed; left empty, it is worked out too.
   */
  const restaurantMode = (rules as { durationMode?: DurationMode | null } | undefined)?.durationMode
  // A nightlife venue (17 December 2026) is booked as a table the same way: no
  // capacity, the end is the server's. Its own choices (table type, package,
  // rules) are checked by the booking service; this guard applies the table rules.
  const atRestaurant =
    (isRestaurantListing((business as { subcategories?: string[] | null }).subcategories ?? []) ||
      isNightlifeListing((business as { subcategories?: string[] | null }).subcategories ?? [])) &&
    !(roomLines && roomLines.length > 0)
  if (atRestaurant && operation === 'create' && !(user?.collection === 'users' && end)) {
    const interval = restaurantBookingInterval(hours, start, restaurantMode)
    // Outside every session: no end, and the check below refuses it as closed.
    end = interval?.end ?? null
    if (interval) data.end = interval.end.toISOString()
  }
  // Any other kind without an end: the collection's required field refuses it.
  if (!end && !atRestaurant) return data

  /**
   * The same booking sent twice (QA CORE-R11). A request with no attempt id has
   * nothing else to tell it from a repeat, so under the listing's booking lock
   * - a second identical request waits here until the first has committed - a
   * customer's identical pending or confirmed booking made in the last two
   * minutes is refused as a duplicate, and the booking service answers with
   * that booking instead (lib/duplicate-booking). Staff entering bookings in
   * the admin are not asked.
   */
  if (operation === 'create' && user?.collection !== 'users' && data.customer && end) {
    await lockBookingSlots(req, businessId)
    const twin = await findRecentTwin(payload, { ...data, business: businessId, start, end })
    if (twin) throw new DuplicateBookingError(twin.id)
  }

  /** Set on a new booking from the listing's own choice; see the end of this hook. */
  const decideStatus = () => {
    if (operation === 'create' && (user?.collection !== 'users' || !data.status)) {
      // Every request waits for the venue's answer, in every service (8 Dec 2026).
      data.status = 'pending'
    }
  }

  if (roomLines && roomLines.length > 0) {
    if (!end) return data
    /*
     * Rooms only at a hotel (core ROOM_TYPE_SUBCATEGORIES; getaways stopped
     * having room types on 20 November 2026). New bookings only: a booking
     * made before that keeps its lines.
     */
    if (
      operation === 'create' &&
      !canHaveRoomTypes((business as { subcategories?: string[] | null }).subcategories ?? [])
    ) {
      throw new APIError(unavailableMessage('room-unknown'), 400)
    }
    const id = Number(businessId)
    const [typesBy, existingBy, closures] = await Promise.all([
      roomTypesFor(payload, [id], { req }),
      roomBookingsFor(payload, [id], start, end, req),
      closedPeriods(payload, businessId, start, end),
    ])
    const verdict = checkRoomRequest({
      rules,
      closures,
      types: typesBy.get(id) ?? [],
      existing: existingBy.get(id) ?? [],
      request: {
        interval: { start, end },
        guests: Number(data.partySize ?? originalDoc?.partySize ?? 1),
        adults: splitParty(
          Number(data.partySize ?? originalDoc?.partySize ?? 1),
          Number(data.children ?? originalDoc?.children ?? 0) || 0,
        ).adults,
        lines: roomLines.map((line) => ({ ...line, option: null })),
        ...(self !== null ? { excludeBookingId: self } : {}),
      },
    })
    if (!verdict.ok) throw new APIError(unavailableMessage(verdict.reason), 400)

    decideStatus()
    return data
  }

  /**
   * A hotel with room types is booked from its room lines: a new booking
   * without any would be judged only by the listing's single capacity, with no
   * room inventory and no price. Refused for customers and the booking service;
   * staff may still enter one in the admin.
   */
  if (
    operation === 'create' &&
    user?.collection !== 'users' &&
    canHaveRoomTypes((business as { subcategories?: string[] | null }).subcategories ?? [])
  ) {
    const id = Number(businessId)
    const typesBy = await roomTypesFor(payload, [id], { req })
    if ((typesBy.get(id)?.length ?? 0) > 0) {
      throw new APIError(unavailableMessage('no-rooms-chosen'), 400)
    }
  }

  /**
   * Restaurant seating areas (Task 8, core/seating). A listing without areas
   * books as it always did, and an area sent to it is dropped (the database
   * trigger would refuse an area the listing does not have). A listing with
   * areas counts a booking only against its area's tables, so its count is
   * taken under the listing's booking lock (lib/booking-lock): two requests
   * for the last table in an area queue here, and the second counts after
   * the first has committed. The capacity trigger takes the same lock, so
   * listings without areas keep exactly the guarantee they had.
   */
  const wholeProperty = isWholeProperty(business)
  let areas = wholeProperty ? [] : seatingAreasOf(business as never)
  const requestedArea = (
    data.areaId !== undefined
      ? data.areaId
      : data.area !== undefined
        ? data.area
        : (originalDoc?.areaId ?? originalDoc?.area)
  ) as string | null | undefined
  const areaTouched = operation === 'create' || data.area !== undefined || data.areaId !== undefined
  if (areas.length === 0) {
    // On update too: an area on a listing without areas would be refused by
    // the trigger and is meaningless to the venue.
    if (areaTouched) {
      data.area = null
      data.areaId = null
    }
  } else {
    /*
     * An area booking stays an area booking: clearing it would turn it into
     * a booking judged only against the listing's capacity. Staff move it to
     * another area instead.
     */
    if (
      originalDoc?.area &&
      ((data.area !== undefined && !data.area) || (data.areaId !== undefined && !data.areaId))
    ) {
      throw new APIError(
        'A booking at a restaurant with seating areas keeps a seating area. Choose another area instead of clearing it.',
        400,
      )
    }
    await lockBookingSlots(req, businessId)
    /*
     * Read the areas again now that the lock is held: a partner's removal or
     * shrink (hooks/protectSeatingAreaBookings takes the same lock) may have
     * committed while this request waited, and the decision must be on what
     * is stored now. Read on the pool, which sees everything committed.
     */
    const fresh = await payload
      .findByID({ collection: 'businesses', id: businessId, depth: 0, overrideAccess: true })
      .catch(() => null)
    if (!fresh) throw new APIError('That business does not exist.', 400)
    areas = seatingAreasOf(fresh as never)
    // Every area removed meanwhile: the listing books as one without areas.
    if (areas.length === 0) {
      data.area = null
      data.areaId = null
    }
  }

  /*
   * A restaurant: the rules, the sessions and the area, and no count of other
   * bookings (lib/restaurant-booking). A booking made before the listing had
   * areas, moved by staff, stays without one rather than being asked for one.
   */
  if (atRestaurant) {
    const legacy = areas.length > 0 && self !== null && !requestedArea
    const closures = await closedPeriods(payload, businessId, start, start)
    const verdict = checkRestaurantRequest({
      rules,
      hours,
      closures,
      areas: legacy ? [] : areas,
      area: requestedArea,
      start,
      partySize: Number(data.partySize ?? originalDoc?.partySize),
      mode: restaurantMode ?? null,
    })
    if (!verdict.ok) throw new APIError(unavailableMessage(verdict.reason), 400)
    // An end staff typed, or kept while moving the start, must still follow it.
    if (end && !isUsableInterval({ start, end })) {
      throw new APIError(unavailableMessage('invalid-interval'), 400)
    }
    if (areas.length > 0 && !legacy) {
      const resolved = resolveSeatingArea(areas, requestedArea)
      if (resolved.ok && resolved.area && areaTouched) {
        data.area = resolved.area.kind
        data.areaId = resolved.area.key
      }
    }
    decideStatus()
    return data
  }

  // Every other kind has its end by now (checked above).
  if (!end) return data

  /**
   * Only the bookings that could conflict, filtered in the database.
   *
   * The overlap condition is the half-open rule expressed as a query: a booking
   * conflicts when it starts before this one ends and ends after this one
   * starts. Loading a business's whole history and filtering in memory would
   * work today and stop working at the first busy venue.
   */
  const existing = await payload.find({
    collection: 'bookings',
    depth: 0,
    limit: 200,
    pagination: false,
    overrideAccess: true,
    where: {
      and: [
        { business: { equals: businessId } },
        { status: { in: [...OCCUPYING_STATUSES] } },
        // A guest house reads a little wider: cleaning nights (lib/stay-booking).
        {
          start: {
            less_than: new Date(
              end.getTime() + (wholeProperty ? CLEANING_QUERY_MARGIN_MS : 0),
            ).toISOString(),
          },
        },
        {
          end: {
            greater_than: new Date(
              start.getTime() - (wholeProperty ? CLEANING_QUERY_MARGIN_MS : 0),
            ).toISOString(),
          },
        },
        // As the database trigger counts: room bookings (room_count > 0) are
        // counted against room types, not the listing's capacity. A guest house
        // keeps counting every booking, as it always has.
        ...(wholeProperty
          ? []
          : [{ or: [{ roomCount: { equals: 0 } }, { roomCount: { exists: false } }] }]),
      ],
    },
  })

  /**
   * The days this venue has said it is shut.
   *
   * Read with access overridden, because this hook runs as whoever is booking -
   * a customer, who cannot read the Closures collection at all - and the
   * ordinary path would find nothing. A closure nobody can see is a closure that
   * does not close anything.
   *
   * Only the periods that overlap this booking's own days, bounded on both
   * sides, through the same lookup as the booking service and the form's live
   * check (closedPeriods). Bounded on one side only, as this was, a venue with
   * more than 50 future closures could have the relevant one cut off.
   */
  const closures = await closedPeriods(payload, businessId, start, end)

  const occupied: ExistingBooking[] = existing.docs.flatMap((doc) => {
    // A moved booking does not compete with where it used to be.
    if (self !== null && String((doc as { id: unknown }).id) === String(self)) return []
    const docStart = asDate((doc as { start?: unknown }).start)
    const docEnd = asDate((doc as { end?: unknown }).end)
    if (!docStart || !docEnd) return []
    return [
      {
        id: (doc as { id: string | number }).id,
        start: docStart,
        end: docEnd,
        status: (doc as { status: BookingStatus }).status,
        area: ((doc as { area?: unknown }).area as string | null | undefined) ?? null,
      },
    ]
  })

  /**
   * A guest house is one property: one stay at a time, at least the owner's
   * minimum nights, at most their guest cap (lib/stay-booking, Task 6). The
   * same overlapping bookings, read the same way, are counted against a
   * capacity of 1.
   */
  const partySize = Number(data.partySize ?? originalDoc?.partySize)
  const children = Number.isFinite(partySize)
    ? splitParty(partySize, Number(data.children ?? originalDoc?.children ?? 0) || 0).children
    : 0
  /*
   * A booking made before the listing had areas, moved by staff, stays
   * without one: judged as the trigger judges it, against the listing's
   * capacity and the other bookings without an area.
   */
  const legacyAtAreas = areas.length > 0 && self !== null && !requestedArea
  const verdict = wholeProperty
    ? checkStayRequest({
        rules,
        closures,
        existing: occupied,
        stay: stayConfigOf(business),
        request: {
          interval: { start, end },
          adults: partySize - children,
          children,
          ...(self !== null ? { excludeBookingId: self } : {}),
        },
      })
    : legacyAtAreas
      ? checkAvailability({
          rules,
          hours,
          closures,
          existing: occupied.filter((booking) => !booking.area),
          request: { interval: { start, end }, partySize },
        })
      : checkSeatingRequest({
          rules,
          hours,
          closures,
          existing: occupied,
          areas,
          area: requestedArea,
          request: {
            interval: { start, end },
            partySize,
          },
        })

  if (!verdict.ok) {
    throw new APIError(unavailableMessage(verdict.reason), 400)
  }

  if (areas.length > 0 && !legacyAtAreas) {
    const resolved = resolveSeatingArea(areas, requestedArea)
    if (resolved.ok && resolved.area && areaTouched) {
      data.area = resolved.area.kind
      data.areaId = resolved.area.key
    }
  }

  /**
   * Whether a new booking starts confirmed or merely requested is decided here,
   * not by the caller. There is no auto-confirm any more: every request waits
   * for the venue to accept it.
   *
   * Staff may still set a status explicitly - they are often entering a booking
   * that was agreed on the phone.
   */
  decideStatus()

  return data
}

/**
 * The booking's status as stored right now, with its row locked until this
 * save's transaction ends. Null when it cannot be asked (no database in
 * reach, or an id that is not a number), in which case the save goes ahead
 * as it always did.
 *
 * Runs on the save's own transaction, which Payload opens for every update,
 * so the lock is held through the write and released at commit; the same
 * lookup Payload's own `getTransaction` does, which the adapter does not
 * export. `FOR UPDATE` makes a second save of the same booking wait here,
 * then read the status the first one committed.
 */
export async function lockedStatus(
  req: PayloadRequest,
  id: unknown,
): Promise<BookingStatus | null> {
  const bookingId = Number(id)
  const db = await transactionDb(req)
  if (!db || !Number.isInteger(bookingId)) return null

  const result = await db.execute(
    sql`SELECT "status" FROM "payload"."bookings" WHERE "id" = ${bookingId} FOR UPDATE`,
  )
  const row = result.rows?.[0] as { status?: unknown } | undefined
  return typeof row?.status === 'string' ? (row.status as BookingStatus) : null
}
