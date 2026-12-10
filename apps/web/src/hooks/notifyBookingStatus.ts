import type { CollectionAfterChangeHook } from 'payload'
import type { BookingStatus } from '@vardenia/core'
import {
  cancelDeadline,
  cancelNoticeFor,
  cancelNoticeWording,
  isRestaurantListing,
  type CancelNoticeWording,
} from '@vardenia/core'
import { isLocale, type Locale } from '@vardenia/i18n'
import type { PayloadRequest } from 'payload'
import {
  outcomeFor,
  sendBookingOutcome,
  sendVenueCancellation,
  venueOwnerEmails,
} from '../lib/booking-email'
import { reportError } from '../lib/report'
import { sendVisitEmail } from '../lib/visit-email'
import { isRestaurantBooking } from '../lib/booking-kind'

/**
 * Tells the customer when the business answers.
 *
 * Until this existed the loop was open at exactly the point it mattered: a
 * customer got "we have passed your request on" and then nothing, whatever the
 * restaurant decided. They found out by turning up, or by not turning up to a
 * table that was waiting.
 *
 * # Why a hook rather than a call in the partner dashboard
 *
 * Because a booking is answered from three places already - the dashboard, the
 * admin panel, and a staff member fixing something over the phone - and will be
 * answered from more. A notification wired into one button is a notification
 * that silently does not happen from the other two.
 *
 * # It must never fail the write
 *
 * `afterChange` runs after the booking is saved. Throwing here would hand the
 * owner a 500 for a change that succeeded, and they would press Accept again on
 * a booking that is already confirmed. Every failure is reported and swallowed.
 */

/** Fields the hook needs off the saved document, none of which Payload types loosely enough. */
interface BookingDoc {
  business?: unknown
  id: number | string
  status?: BookingStatus
  reference?: string
  start?: string
  end?: string
  partySize?: number
  locale?: string
  customer?: unknown
  declineReason?: string
  availabilityToday?: string | null
  guestAnswer?: string | null
  /** A restaurant booking's duration tag (Task 8), stamped by the service. */
  durationMode?: string | null
}

const idOf = (value: unknown): number | string | null => {
  if (typeof value === 'number' || typeof value === 'string') return value
  const id = (value as { id?: unknown } | null)?.id
  return typeof id === 'number' || typeof id === 'string' ? id : null
}

export const notifyBookingStatus: CollectionAfterChangeHook = async ({
  context,
  doc,
  previousDoc,
  operation,
  req,
}) => {
  /**
   * Only an update can be an answer. A booking created as `confirmed` (by
   * staff, say) already had its confirmation sent by
   * the request route, and sending again from here would mean two identical
   * emails for one booking.
   */
  if (operation !== 'update') return doc

  const current = doc as BookingDoc
  const previous = previousDoc as BookingDoc

  const from = previous?.status
  const to = current?.status
  if (!from || !to) return doc

  // A request declined because nobody answered it in time (lib/booking-expiry)
  // is its own news for the guest, and none for the venue: it was theirs to answer.
  const expired = context?.autoDeclined === true
  const outcome = expired ? 'expired' : outcomeFor(from, to)
  if (!outcome) return doc

  /**
   * A no-show always tells the guest, whoever sets it (owner or staff), with a
   * one-tap "I did come". The venue is not emailed: it made the call. Never
   * throws (sendVisitEmail reports its own failures).
   */
  if (outcome === 'no-show') {
    await sendVisitEmail(req.payload, Number(current.id), 'no-show')
    return doc
  }

  /**
   * The review invitation says the business marked the visit done. An automatic
   * completion (lib/statements) marked nothing, and a guest who answered that
   * they did not come must not be invited to review. Both stay reviewable or
   * not by the review rule itself; this is only about what we write.
   *
   * Visit confirmation (8 Dec 2026): a scan (`visitConfirmed`) and the 24 h job
   * (`autoCompleted`) send their own email ("recorded" / "auto", lib/visit-email)
   * from the service, so this hook must not send a second one. Staff completing
   * by hand keep the invitation.
   */
  if (
    outcome === 'completed' &&
    (context?.autoCompleted === true ||
      context?.visitConfirmed === true ||
      current.guestAnswer === 'did-not-come')
  ) {
    return doc
  }

  const actor = req?.user?.collection

  /**
   * The venue is told when a booking it was holding is called off by anybody but
   * itself.
   *
   * This is the half a dashboard does not solve. A restaurant does not sit
   * refreshing a page, so without a message the table stays held for somebody
   * who decided last week not to come - and they find out when the evening is
   * over. An owner who cancelled it themselves already knows.
   */
  if (to === 'cancelled' && actor !== 'business-users' && !expired) {
    await notifyVenue(current, from, req).catch(async (error) => {
      await reportError(error, {
        source: 'booking.venue-cancellation',
        extra: { booking: current.id },
      })
    })
  }

  /**
   * A customer who cancels their own booking is not told that their booking was
   * cancelled. They just did it, they watched it happen, and an email saying so
   * is the kind of message that trains people to stop reading ours.
   *
   * Checked on the collection rather than by comparing ids, because the question
   * is "did the person affected make this change", and a staff member cancelling
   * on a customer's behalf over the phone should still produce a record in the
   * customer's inbox.
   */
  if (actor === 'customers') return doc

  /**
   * An account being closed cancels its own upcoming bookings, and the person
   * who asked for that does not need an email about each one - least of all
   * wording that blames the venue for it. Set by lib/account-deletion; the venue
   * notification above still runs, because the table really is free.
   */
  if (context?.closingAccount === true) return doc

  try {
    const customerId = idOf(current.customer)
    if (customerId === null) return doc

    /**
     * Fetched with access overridden. The hook runs as whoever made the change -
     * usually a business owner, who is not allowed to read the Customers
     * collection at all - so the ordinary path would find nothing and the email
     * would silently never send.
     */
    const customer = await req.payload.findByID({
      collection: 'customers',
      id: customerId,
      depth: 0,
      overrideAccess: true,
    })

    const email = String((customer as { email?: unknown }).email ?? '')
    if (!email) return doc

    const start = new Date(String(current.start))
    const end = new Date(String(current.end))
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return doc

    let businessName: string | undefined
    let availability: string | undefined
    let cancelUntil: Date | undefined
    let cancelWording: CancelNoticeWording | undefined
    let heldFor: '2h' | 'open' | undefined
    const businessId = idOf(current.business)
    const wantsAvailability = String(current.availabilityToday ?? '').trim() !== ''
    // Read for every answer since 10 December 2026: each email names the place.
    if (businessId !== null) {
      const business = await req.payload
        .findByID({ collection: 'businesses', id: businessId, depth: 0, overrideAccess: true })
        .catch(() => null)
      businessName = String((business as { name?: unknown } | null)?.name ?? '') || undefined
      /**
       * Restaurants only. The field is open to any owner through the API, and
       * "what the restaurant can offer today" in a hotel's email would be wrong.
       */
      const subcategories = (business as { subcategories?: unknown } | null)?.subcategories
      if (
        wantsAvailability &&
        isRestaurantListing(Array.isArray(subcategories) ? (subcategories as string[]) : [])
      ) {
        availability = String(current.availabilityToday).trim()
      }
      /**
       * The cancellation notice (Task 7, B10; Task 12b), stated in the
       * acceptance: the cut-off is the start minus the listing's current
       * notice, as the guard applies it. Restaurants, hotels and guest
       * houses; a room line or a stay is worded for the property.
       */
      if (outcome === 'confirmed') {
        const rooms = (current as { rooms?: unknown }).rooms
        const kinds = Array.isArray(subcategories) ? (subcategories as string[]) : []
        const notice = cancelNoticeFor({
          subcategories: kinds,
          noticeHours: (
            business as { booking?: { cancellationNoticeHours?: unknown } | null } | null
          )?.booking?.cancellationNoticeHours,
        })
        cancelWording = cancelNoticeWording({
          subcategories: kinds,
          roomBooking: Array.isArray(rooms) && rooms.length > 0,
        })
        cancelUntil = cancelDeadline(start, notice) ?? undefined
        /*
         * A restaurant table's duration tag (PRD B3, final review): the one
         * stamped on the booking, unset read as two hours like the service.
         * A passed cut-off is worded as closed by the email itself.
         */
        if (isRestaurantBooking({ durationMode: current.durationMode, business })) {
          heldFor = current.durationMode === 'open' ? 'open' : '2h'
        }
      }
    }

    const storedTotal = (current as unknown as { price?: { total?: unknown } | null }).price?.total
    await sendBookingOutcome({
      payload: req.payload,
      to: email,
      name: String((customer as { name?: unknown }).name ?? ''),
      reference: String(current.reference ?? ''),
      outcome,
      start,
      end,
      partySize: Number(current.partySize ?? 1),
      businessName,
      // The stored quote, on an accepted booking (10 December 2026).
      ...(typeof storedTotal === 'number' ? { total: storedTotal } : {}),
      // Captured when they booked. See the field on the Bookings collection.
      // Any language the site has, not just Arabic: this read `=== 'ar' ? 'ar'
      // : 'en'`, so the answer to a French booking would have come in English.
      // Anything unrecognised - a row from before a language existed - is English.
      locale: isLocale(String(current.locale ?? '')) ? (current.locale as Locale) : 'en',
      /**
       * Read off the saved document, not off the request, so it reaches the
       * customer however the booking was answered - the dashboard, the admin
       * panel, or a staff member on the phone. That is the same reason this is a
       * hook rather than a call behind the Decline button.
       */
      reason: String(current.declineReason ?? ''),
      availability,
      cancelUntil,
      cancelWording,
      heldFor,
      // Declined after the guest house answer window, not at check-in.
      ...(expired && typeof context?.answerWindowHours === 'number'
        ? { expiredWindowHours: context.answerWindowHours }
        : {}),
    })
  } catch (error) {
    await reportError(error, {
      source: 'booking.status-notification',
      extra: { booking: current.id, from, to },
    })
  }

  return doc
}

/**
 * Writes to whoever manages the listing.
 *
 * Everything is read with access overridden, because the hook runs as whoever
 * made the change - a customer, who may read neither the business-users
 * collection nor anybody else's record. The ordinary path would find nothing and
 * the venue would simply never hear.
 *
 * A listing with no partner account attached is silent rather than an error.
 * Most listings have none: they were onboarded by us and their bookings are
 * answered from the admin, which is a perfectly good arrangement and not a
 * failure to report.
 */
async function notifyVenue(booking: BookingDoc, from: BookingStatus, req: PayloadRequest) {
  const businessId = idOf(booking.business)
  if (businessId === null) return

  const recipients = await venueOwnerEmails(req.payload, businessId)
  if (recipients.length === 0) return

  const business = await req.payload
    .findByID({
      collection: 'businesses',
      id: businessId,
      depth: 0,
      overrideAccess: true,
      trash: true,
    })
    .catch(() => null)

  const customerId = idOf(booking.customer)
  const customer =
    customerId === null
      ? null
      : await req.payload
          .findByID({ collection: 'customers', id: customerId, depth: 0, overrideAccess: true })
          .catch(() => null)

  const start = new Date(String(booking.start))
  if (Number.isNaN(start.getTime())) return

  for (const to of recipients) {
    await sendVenueCancellation({
      payload: req.payload,
      to,
      businessName: String((business as { name?: unknown } | null)?.name ?? 'your listing'),
      guestName: String((customer as { name?: unknown } | null)?.name ?? ''),
      reference: String(booking.reference ?? ''),
      start,
      // A stay shows its check-in, check-out and nights (10 December 2026).
      ...(Number.isNaN(new Date(String(booking.end)).getTime())
        ? {}
        : { end: new Date(String(booking.end)) }),
      partySize: Number(booking.partySize ?? 1),
      // A confirmed booking freed a table. A pending one was only a request.
      wasConfirmed: from === 'confirmed',
    })
  }
}
