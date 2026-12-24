import type { Access, CollectionConfig, FieldAccess, Where } from 'payload'
import {
  EVENT_TYPES,
  MAX_BILL_CHANGE_NOTE,
  fixedBillFor,
  SEATING_AREA_KEYS,
  SEATING_AREA_NAMES,
  ATTENDANCE_VERDICTS,
  BOOKING_STATUSES,
  GUEST_ANSWERS,
  generateBookingReference,
} from '@vardenia/core'
import { LOCALES, LOCALE_META } from '@vardenia/i18n'
import {
  BUSINESS_USER_COLLECTION,
  CUSTOMER_COLLECTION,
  isAdmin,
  isStaff,
  isStaffFieldLevel,
  isStaffOrOwnerFieldLevel,
  isStaffUser,
  fixedOnceCreated,
  ownedBusinessIds,
} from '../access/index'
import { guardBookingWrite } from '../hooks/guardBookingWrite'
import { notifyBookingStatus } from '../hooks/notifyBookingStatus'
import { alertAttendanceMismatch } from '../hooks/alertAttendanceMismatch'
import { markAttendanceDispute } from '../hooks/markAttendanceDispute'
import { stampAnsweredAt } from '../hooks/stampAnsweredAt'
import { stampAmountEnteredAt } from '../hooks/stampAmountEnteredAt'
import { stampReceiptAmount } from '../hooks/stampReceiptAmount'

/**
 * What the guest spent: the venue enters it and may correct it until the visit
 * is confirmed; staff may always correct it.
 *
 * Until `completed` (the guest's scan, or the 24 hour auto-complete) because
 * the commission is taken of it: once the booking is completed the amount is
 * locked, and a venue that typed it wrong asks the team. Every change re-stamps
 * `amountEnteredAt` (hooks/stampAmountEnteredAt).
 */
const ownerUntilConfirmed: FieldAccess = ({ req, doc }) => {
  if (isStaffUser(req.user)) return true
  if ((req.user as { collection?: string } | null)?.collection !== BUSINESS_USER_COLLECTION) {
    return false
  }
  return (doc as { status?: unknown } | undefined)?.status !== 'completed'
}

const idOf = (value: unknown): string | null => {
  const id = typeof value === 'object' && value !== null ? (value as { id?: unknown }).id : value
  return typeof id === 'string' || typeof id === 'number' ? String(id) : null
}

/**
 * Who reads a booking's price snapshot (Task 7): staff, a partner of the
 * listing it was booked at, and the guest who booked it. The collection read
 * rule already narrows the documents to those three; this checks the
 * document itself as well, so the field holds even where a document reaches
 * someone by another path.
 */
export const bookingPriceRead: FieldAccess = ({ req, doc }) => {
  const user = req.user as { id?: unknown; collection?: string } | null | undefined
  if (isStaffUser(user)) return true
  if (!user || !doc) return false
  const record = doc as { business?: unknown; customer?: unknown }
  if (user.collection === BUSINESS_USER_COLLECTION) {
    const business = idOf(record.business)
    return business !== null && ownedBusinessIds(user).map(String).includes(business)
  }
  if (user.collection === CUSTOMER_COLLECTION) {
    const customer = idOf(record.customer)
    return customer !== null && customer === idOf(user.id)
  }
  return false
}

/**
 * A reservation: one customer, one business, one interval.
 *
 * Three parties can see a booking and they see different things, so the access
 * rules are the substance of this file rather than the fields.
 *
 * - staff  : everything, including internal notes.
 * - owner  : the bookings for the businesses they manage, and nothing else. No
 *            other business's bookings, and no other customer's.
 * - customer : their own bookings only.
 *
 * Every one of those is expressed as a query constraint rather than a boolean,
 * so Payload filters in the database. The difference matters: a boolean rule
 * would let a customer request `/api/bookings` and learn how many bookings exist
 * from the total count even while seeing none of them.
 */

/** Bookings for the businesses this owner manages. */
const ownedBookings = (user: unknown): Where | false => {
  const owned = ownedBusinessIds(user)
  if (owned.length === 0) return false
  return { business: { in: owned } }
}

const readBookings: Access = ({ req }) => {
  const { user } = req
  if (!user) return false

  if (user.collection === 'users') return isStaff({ req } as Parameters<Access>[0])
  if (user.collection === 'business-users') return ownedBookings(user)
  if (user.collection === 'customers') return { customer: { equals: user.id } }

  return false
}

/**
 * Who may change a booking.
 *
 * Deliberately the same shape as reading. What each party may change it *to* is
 * a separate question, enforced in the guard hook: a customer may cancel, an
 * owner may confirm or mark a no-show, and neither may move a booking to a
 * different business.
 */
const updateBookings: Access = ({ req }) => {
  const { user } = req
  if (!user) return false

  if (user.collection === 'users') return isStaff({ req } as Parameters<Access>[0])
  if (user.collection === 'business-users') return ownedBookings(user)
  if (user.collection === 'customers') return { customer: { equals: user.id } }

  return false
}

/**
 * Creating is staff-only for now, for the same reason customer sign-up is.
 *
 * The public booking flow needs an endpoint of its own - one that takes an
 * availability check, a capacity-safe insert and a confirmation email as a
 * single unit. Opening this collection to `customers` before that exists would
 * let a request skip the availability check entirely, since a create through the
 * REST API carries whatever fields the caller sends.
 *
 * The guard hook runs regardless of who is creating, so the invariants hold for
 * staff too.
 */
const createBookings: Access = ({ req }) => isStaff({ req } as Parameters<Access>[0])

export const Bookings: CollectionConfig = {
  slug: 'bookings',

  admin: {
    // Can be grouped by listing in the list view (Group by, then Business), so
    // each listing's entries sit together. See the links on the admin home.
    groupBy: true,
    // Opens on one folder per listing; a folder is the normal list, filtered
    // to that listing. See components/admin/FolderListView.
    components: {
      views: { list: { Component: '/components/admin/FolderListView#FolderListView' } },
    },
    useAsTitle: 'reference',
    defaultColumns: ['reference', 'business', 'start', 'partySize', 'status', 'attendanceDisputed'],
    group: 'Bookings',
    listSearchableFields: ['reference'],
  },

  access: {
    read: readBookings,
    create: createBookings,
    update: updateBookings,
    // Never deleted in the ordinary course of things. A cancelled booking is
    // part of the record - it is what a dispute about a no-show fee is argued
    // from - so cancelling sets a status rather than removing a row.
    delete: isAdmin,
  },

  hooks: {
    beforeValidate: [guardBookingWrite],
    // When the venue first answered; see hooks/stampAnsweredAt.
    // The receipt's total before the dispute flag, which reads it.
    beforeChange: [
      stampAnsweredAt,
      stampAmountEnteredAt,
      stampReceiptAmount,
      markAttendanceDispute,
    ],
    /**
     * Tells the customer when the business accepts or declines. On the
     * collection rather than in the partner dashboard, because a booking is
     * answered from there, from the admin panel, and by staff on the phone -
     * and a notification wired to one button does not fire from the others.
     */
    afterChange: [notifyBookingStatus, alertAttendanceMismatch],
  },

  fields: [
    {
      /**
       * The booking as staff read it, with only the moves allowed from its
       * saved status. Nothing stored: the buttons set status (and the decline
       * reason). See components/admin/BookingCard.
       */
      name: 'bookingCard',
      type: 'ui',
      admin: { components: { Field: '/components/admin/BookingCard#BookingCard' } },
    },
    {
      /**
       * A disputed visit with the venue's account, the guest's and the guest's
       * receipt side by side. Nothing stored: the buttons set "Team decision".
       * Shown only when there is a dispute, a decision or a receipt. See
       * components/admin/BookingDispute.
       */
      name: 'bookingDispute',
      type: 'ui',
      admin: { components: { Field: '/components/admin/BookingDispute#BookingDispute' } },
    },
    {
      name: 'reference',
      type: 'text',
      unique: true,
      index: true,
      admin: {
        readOnly: true,
        description: 'What the customer quotes. Generated, never edited.',
      },
      hooks: {
        beforeValidate: [
          ({ value, operation }) => {
            if (operation === 'create' && !value) return generateBookingReference()
            return value
          },
        ],
      },
    },

    {
      name: 'business',
      label: 'Listing',
      type: 'relationship',
      relationTo: 'businesses',
      required: true,
      index: true,
      // guardBookingWrite refuses a move too; this is what the admin shows.
      access: { update: fixedOnceCreated },
    },

    {
      name: 'customer',
      type: 'relationship',
      relationTo: 'customers',
      required: true,
      index: true,
      access: { update: fixedOnceCreated },
    },

    {
      type: 'row',
      fields: [
        /*
         * Staff only once the booking exists. A guest or venue may update the
         * booking, to cancel or answer it, and without this the same request
         * could move it to another night. Staff moving one is re-checked for
         * availability in guardBookingWrite.
         */
        {
          name: 'start',
          type: 'date',
          required: true,
          index: true,
          access: { update: isStaffFieldLevel },
          // Day and time: a day-only picker showed 08/18/2026 for a 17:00
          // table, and changing the day could lose the time.
          admin: {
            width: '50%',
            date: {
              pickerAppearance: 'dayAndTime',
              timeFormat: 'HH:mm',
              displayFormat: 'd MMM yyyy, HH:mm',
            },
          },
        },
        {
          name: 'end',
          type: 'date',
          required: true,
          access: { update: isStaffFieldLevel },
          admin: {
            width: '50%',
            date: {
              pickerAppearance: 'dayAndTime',
              timeFormat: 'HH:mm',
              displayFormat: 'd MMM yyyy, HH:mm',
            },
          },
        },
      ],
    },

    {
      name: 'partySize',
      label: 'Party',
      type: 'number',
      required: true,
      min: 1,
      defaultValue: 2,
      // The fee is charged per guest for some venues. Staff only, re-checked.
      access: { update: isStaffFieldLevel },
    },
    {
      /**
       * Of the party, how many are children (18 November 2026). Asked on hotel
       * bookings, as Booking.com does: adults need adult places in the rooms,
       * children may also use the extra places. 0 for everything else.
       */
      name: 'children',
      type: 'number',
      min: 0,
      defaultValue: 0,
      access: { update: isStaffFieldLevel },
      admin: { condition: (data) => Number(data?.children) > 0 },
    },

    {
      /**
       * Which of the listing's seating areas, when it has several of one kind
       * (core seatingAreasOf key: `outdoor`, or `outdoor:<row id>`). `area`
       * above keeps the kind. Set by guardBookingWrite and the booking service.
       */
      name: 'areaId',
      label: 'Seating area (specific)',
      type: 'text',
      maxLength: 80,
      access: { update: isStaffFieldLevel },
      admin: { condition: (data) => Boolean(data?.areaId), readOnly: true },
    },

    {
      /**
       * The restaurant seating area this booking holds (Task 8, core/seating):
       * `indoor`, `indoor-smoking`, `outdoor` or `outdoor-smoking`. Set on
       * every new booking at a restaurant with seating areas (required there,
       * and one of the listing's), and counted only against bookings of the
       * same area, against that area's tables - by guardBookingWrite and by
       * the capacity trigger. Empty everywhere else, and on bookings made
       * before the listing had areas (they count against no area).
       *
       * Staff only once the booking exists, like the times: moving a booking
       * to another area is re-checked in guardBookingWrite.
       */
      name: 'area',
      label: 'Seating area',
      type: 'select',
      options: SEATING_AREA_KEYS.map((key) => ({ label: SEATING_AREA_NAMES[key], value: key })),
      access: { update: isStaffFieldLevel },
      admin: { condition: (data) => Boolean(data?.area) },
    },

    {
      /**
       * The room or unit type a stay asked for, as a label. Empty for a table
       * booking, and for a stay at a place that offers only one kind of room.
       * It is a note the venue reads, not a separate capacity - see the room
       * types on the listing's booking rules.
       */
      name: 'roomType',
      type: 'text',
      access: { update: isStaffFieldLevel },
      admin: {
        description: 'The room or unit type requested, for a stay. Empty for a table booking.',
      },
    },

    {
      /**
       * The rooms a hotel booking holds (17 November 2026): one line per room
       * type and option, with how many rooms. Empty for every other booking,
       * which keeps the listing's single capacity as before.
       *
       * The name and the option's wording are copied in when the booking is
       * made, so the reservation book and the emails still read correctly if
       * the hotel later renames the room. What counts against the hotel's rooms
       * is `roomType` and `count`, per night: lib/room-availability, and the
       * database trigger installed with the room types migration.
       */
      name: 'rooms',
      type: 'array',
      access: { update: isStaffFieldLevel },
      labels: { singular: 'Room', plural: 'Rooms' },
      admin: {
        condition: (data) => Array.isArray(data?.rooms) && data.rooms.length > 0,
        description: 'The rooms this hotel booking holds.',
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'roomType',
              type: 'relationship',
              relationTo: 'room-types',
              required: true,
              index: true,
            },
            { name: 'count', type: 'number', required: true, min: 1, max: 50, defaultValue: 1 },
          ],
        },
        { name: 'roomName', type: 'text' },
        { name: 'optionId', type: 'text' },
        { name: 'optionLabel', type: 'text' },
      ],
    },
    {
      /**
       * How many rooms the booking holds in all; 0 for everything that is not a
       * room booking. Set by guardBookingWrite from `rooms`, never typed.
       *
       * A column of its own because the database needs it before the lines
       * exist: the listing-capacity trigger runs when the booking row is
       * inserted, and Payload writes the lines afterwards. A room booking is
       * counted against its room types instead (see the room types migration),
       * so that trigger skips a row whose count is above 0.
       */
      name: 'roomCount',
      type: 'number',
      defaultValue: 0,
      access: { create: isStaffFieldLevel, update: isStaffFieldLevel },
      admin: { readOnly: true, condition: (data) => Number(data?.roomCount) > 0 },
    },

    /**
     * The price the guest was quoted, as it stood when they booked (Task 7,
     * 20 November 2026). A hotel: nights x the chosen option's price x rooms,
     * per room line. A guest house: the stay quote (core quoteStay), with the
     * package chosen. Empty for restaurants, and for a booking whose prices
     * were not set (an unpriced room option or no stay price): never a zero
     * total, never a partial one.
     *
     * Written only by the booking service, with access overridden, and only
     * on create (guardBookingWrite drops it from every other write, and the
     * field refuses create and update through the API). Staff cannot edit it
     * either: it is the record of what was quoted, and correcting a price is
     * done on the bill (`amount`), not by rewriting the quote. Editing a room
     * or stay price later never touches it, and moving a booking's dates does
     * not reprice it.
     */
    {
      name: 'price',
      type: 'group',
      access: {
        read: bookingPriceRead,
        create: () => false,
        update: () => false,
      },
      admin: {
        readOnly: true,
        condition: (data) => typeof data?.price?.total === 'number',
        description: 'The price quoted when the booking was made. Set automatically, never edited.',
      },
      fields: [
        { name: 'total', label: 'Total (USD)', type: 'number', min: 0 },
        { name: 'currency', type: 'text' },
        { name: 'nights', type: 'number', min: 0 },
        {
          name: 'lines',
          type: 'array',
          fields: [
            { name: 'label', type: 'text' },
            { name: 'amount', label: 'Amount (USD)', type: 'number', min: 0 },
          ],
        },
        {
          name: 'quotedAt',
          label: 'Quoted at',
          type: 'date',
          admin: { date: { pickerAppearance: 'dayAndTime', displayFormat: 'd MMM yyyy, HH:mm' } },
        },
      ],
    },

    {
      /**
       * What a nightlife booking remembers (17 December 2026): the event night
       * it falls on, the table type, the package and extra chosen (their
       * prices are in `price.lines`), the occasion and when the guest accepted
       * the house rules. Written once by the booking service, never through
       * the API; read like the price: staff, the venue and the guest. Empty on
       * every other booking.
       */
      name: 'nightlife',
      type: 'group',
      access: {
        read: bookingPriceRead,
        create: () => false,
        // Staff can correct what the guest wrote (a typo in the occasion); nobody else.
        update: isStaffFieldLevel,
      },
      admin: {
        condition: (data) =>
          Boolean(
            data?.nightlife?.tableTypeId ||
            data?.nightlife?.packageId ||
            data?.nightlife?.eventName ||
            data?.nightlife?.rulesAcceptedAt,
          ),
        description: 'Set when a nightlife booking is made. Staff can correct it.',
      },
      fields: [
        { name: 'eventName', type: 'text', maxLength: 80 },
        {
          name: 'eventType',
          type: 'select',
          options: EVENT_TYPES.map((value) => ({ label: value, value })),
        },
        { name: 'tableTypeId', type: 'text', maxLength: 80 },
        { name: 'tableTypeName', type: 'text', maxLength: 80 },
        { name: 'smoking', type: 'checkbox' },
        { name: 'occasion', type: 'text', maxLength: 80 },
        { name: 'packageId', type: 'text', maxLength: 80 },
        { name: 'extraId', type: 'text', maxLength: 80 },
        {
          name: 'rulesAcceptedAt',
          type: 'date',
          admin: { date: { pickerAppearance: 'dayAndTime', displayFormat: 'd MMM yyyy, HH:mm' } },
        },
      ],
    },

    {
      name: 'status',
      type: 'select',
      required: true,
      index: true,
      defaultValue: 'pending',
      options: BOOKING_STATUSES.map((status) => ({
        label: status.charAt(0).toUpperCase() + status.slice(1).replace('-', ' '),
        value: status,
      })),
      admin: {
        position: 'sidebar',
        description: 'Change it with the buttons on the booking, then Save.',
      },
    },

    {
      name: 'notes',
      type: 'textarea',
      // The guest's own words at booking time. Account deletion clears it with
      // overrideAccess; nobody edits it afterwards.
      access: { update: fixedOnceCreated },
      admin: {
        description: 'What the customer told us - a dietary requirement, an anniversary.',
      },
    },

    /**
     * Which language to write to this customer in.
     *
     * Captured from the page they booked on, because that is the only moment we
     * ever know it. The confirmation email had it from the request and every
     * message after that - the business accepting, the business cancelling - is
     * sent from a hook with no request behind it, so without this the whole
     * follow-up conversation would default to English for an Arabic reader.
     *
     * On the booking rather than on the customer: it is a fact about how they
     * arrived, and a Beirut household that reads the site in Arabic may well have
     * a member who books in English. The most recent booking is the better guess
     * either way.
     */
    /*
     * Every UI language, built from the list rather than written out. It was
     * English and Arabic only, so a booking made in French could not be stored
     * - the request was refused before it got here, and the column's enum would
     * have refused it if it had not been. Adding a value to this list is a
     * migration (the enum), which is also why it is derived: a language added to
     * @vardenia/i18n arrives here in the same change. See the migration
     * 20260923_booking_locales.
     */
    {
      name: 'locale',
      type: 'select',
      defaultValue: 'en',
      access: { update: isStaffFieldLevel },
      options: LOCALES.map((code) => ({ label: LOCALE_META[code].label, value: code })),
      admin: {
        description: 'The language this customer is written to in.',
        position: 'sidebar',
      },
    },

    /**
     * Why the venue turned this booking down, in their words.
     *
     * A decline used to arrive as a flat "the business was not able to take this
     * booking" and nothing else, which reads as a door closing. "We are closed
     * that week" or "we only have the 21:30 sitting left" is the same refusal
     * and an entirely different message - the second one tells the guest what to
     * try instead.
     *
     * Optional, always. A venue answering thirty requests at the end of a shift
     * must not be made to justify each one, and a required field would only
     * teach people to type a full stop.
     *
     * # Who may write it
     *
     * The venue and staff, never the customer, even though a customer may update
     * this document to cancel their own booking. Field-level access is the only
     * thing that separates those two: without it, a customer's PATCH could set
     * the sentence we attribute to the restaurant. They may read it - it is a
     * message written to them - and it reaches them by email either way.
     *
     * Capped rather than a textarea. It goes into an email as one line, and a
     * limit is what keeps it that.
     */
    {
      /**
       * When the venue first confirmed or declined this request. Set by the
       * server only (hooks/stampAnsweredAt), and what "usually answers within
       * X hours" on the listing is worked out from.
       */
      name: 'answeredAt',
      label: 'Answered at',
      type: 'date',
      index: true,
      admin: {
        readOnly: true,
        position: 'sidebar',
        date: { pickerAppearance: 'dayAndTime', displayFormat: 'd MMM yyyy, HH:mm' },
        description: 'When the venue first confirmed or declined it. Set automatically.',
      },
    },
    {
      /**
       * When the venue was reminded that a request is still waiting (hotels and
       * guest houses, 24 hours after the request; lib/stay-requests). Set by the
       * server only, so the reminder goes once.
       */
      name: 'ownerRemindedAt',
      label: 'Venue reminded at',
      type: 'date',
      access: { create: () => false, update: () => false },
      admin: {
        readOnly: true,
        position: 'sidebar',
        date: { pickerAppearance: 'dayAndTime', displayFormat: 'd MMM yyyy, HH:mm' },
        description: 'When the venue was reminded about this waiting request. Set automatically.',
      },
    },
    {
      /**
       * The restaurant duration tag the booking was made with (Task 8):
       * '2h' or 'open' (to the session's close). A snapshot of the listing's
       * `booking.durationMode`, written by the booking service only, so the
       * "Did you go?" email goes out at closing for 'open' bookings. Empty on
       * older bookings and everything but restaurants (read as '2h'). Matches
       * bookings.duration_mode (migration 20261205_100000_restaurant_booking);
       * no enumName, so the type is enum_bookings_duration_mode.
       */
      name: 'durationMode',
      type: 'select',
      options: [
        { label: '2 hours', value: '2h' },
        { label: 'Open (to closing)', value: 'open' },
      ],
      access: { create: () => false, update: () => false },
      admin: {
        readOnly: true,
        description: 'Set automatically when a restaurant booking is made.',
      },
    },
    {
      name: 'declineReason',
      type: 'text',
      maxLength: 500,
      access: { update: isStaffOrOwnerFieldLevel },
      admin: {
        description: 'Optional. Sent to the guest when a booking is declined or called off.',
      },
    },
    {
      /**
       * A restaurant's offer when it turns a request down: "we are full at 20:00
       * but have a table at 21:30". Printed under the reason in the email and in
       * My bookings. Matches the column bookings.availability_today (migration
       * 20261205_100000_restaurant_booking). Restaurants only in practice: the
       * email drops it for any other kind of listing.
       */
      name: 'availabilityToday',
      type: 'text',
      maxLength: 300,
      access: { update: isStaffOrOwnerFieldLevel },
      admin: {
        description:
          'Optional. What the restaurant can offer the guest today, sent with a decline.',
      },
    },

    /**
     * Staff only, for now.
     *
     * Owners will want this once they have a dashboard - a note about a difficult
     * table is exactly the restaurant's own record - and widening it then is one
     * access function. Starting narrower is the direction that fails safely.
     *
     * What must never change is that the customer cannot read it. `access.read`
     * is the only thing that keeps a field out of an API response;
     * `admin.condition` hides it in the panel and serialises it anyway.
     */
    {
      name: 'internalNotes',
      type: 'textarea',
      access: { read: isStaffFieldLevel, update: isStaffFieldLevel },
      admin: { description: 'Not visible to the customer.' },
    },

    /**
     * The booking form's id for one attempt, so a retry after a lost answer
     * returns this booking instead of making a second (lib/booking-service).
     * Unique in the database, which is what holds when two copies of the same
     * request arrive together. Never shown, and fixed once written.
     */
    {
      name: 'requestId',
      type: 'text',
      unique: true,
      access: { read: isStaffFieldLevel, update: fixedOnceCreated },
      admin: { hidden: true },
    },

    /**
     * Did the guest come, in the guest's own words (see core/attendance).
     *
     * Asked by email a couple of hours after the visit, and from the passport.
     * Written only by the server with access overridden (lib/attendance), so
     * neither the guest editing their booking nor the venue can set it here.
     * Staff may correct one, which is why update is staff and not nobody.
     */
    /**
     * Visit confirmation (8 December 2026). Written by server code only
     * (access overridden there): the guest's scan, the 24 hour auto-complete
     * and the guest's "Report a problem". Nothing here is edited by hand.
     */
    {
      type: 'collapsible',
      label: 'Visit confirmation',
      admin: { position: 'sidebar', initCollapsed: true },
      fields: [
        {
          name: 'visitConfirmedAt',
          label: 'Visit confirmed on',
          type: 'date',
          access: { create: () => false, update: () => false },
          admin: {
            readOnly: true,
            date: { pickerAppearance: 'dayAndTime', displayFormat: 'd MMM yyyy, HH:mm' },
          },
        },
        {
          name: 'visitConfirmedBy',
          label: 'Confirmed by',
          type: 'select',
          options: [
            { label: 'The guest scanned the code', value: 'scan' },
            { label: 'Completed automatically after 24 hours', value: 'auto' },
          ],
          access: { create: () => false, update: () => false },
          admin: { readOnly: true },
        },
        {
          name: 'problemReportedAt',
          label: 'Problem reported on',
          type: 'date',
          access: { read: isStaffOrOwnerFieldLevel, create: () => false, update: () => false },
          admin: {
            readOnly: true,
            description: 'The guest reported a problem with this visit. Billing waits for staff.',
            date: { pickerAppearance: 'dayAndTime', displayFormat: 'd MMM yyyy, HH:mm' },
          },
        },
        {
          name: 'problemReason',
          label: 'Reason given',
          type: 'select',
          options: [
            { label: 'Did not come', value: 'did-not-come' },
            { label: 'The amount differs', value: 'amount-differs' },
          ],
          access: { read: isStaffOrOwnerFieldLevel, create: () => false, update: () => false },
          admin: {
            readOnly: true,
            description:
              'Why the guest reported it. If the team sides with the guest: "did not come" bills nothing, "amount differs" bills the amount below.',
          },
        },
        {
          name: 'problemAmount',
          label: 'Amount the guest says (USD)',
          type: 'number',
          min: 0,
          access: { read: isStaffOrOwnerFieldLevel, create: () => false, update: () => false },
          admin: { readOnly: true, description: 'Only for "the amount differs".' },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Did the guest come?',
      admin: { position: 'sidebar', initCollapsed: false },
      fields: [
        {
          name: 'guestAnswer',
          label: 'The guest says',
          type: 'select',
          index: true,
          options: GUEST_ANSWERS.map((value) => ({
            label: value === 'came' ? 'I came' : 'I did not come',
            value,
          })),
          access: { create: () => false, update: isStaffFieldLevel },
          admin: { description: 'Their answer to "Did you go?". Empty until they answer.' },
        },
        {
          name: 'guestAnsweredAt',
          label: 'Answered on',
          type: 'date',
          access: { create: () => false, update: () => false },
          admin: {
            readOnly: true,
            date: { pickerAppearance: 'dayAndTime', displayFormat: 'd MMM yyyy, HH:mm' },
          },
        },
        {
          name: 'attendanceAskedAt',
          label: 'Asked on',
          type: 'date',
          index: true,
          access: { read: isStaffFieldLevel, create: () => false, update: () => false },
          admin: {
            readOnly: true,
            date: { pickerAppearance: 'dayAndTime', displayFormat: 'd MMM yyyy, HH:mm' },
          },
        },
        {
          /**
           * True while the guest and the venue disagree and nobody has
           * decided. Set by hooks/markAttendanceDispute on every save, never
           * by hand: it is what the admin home and the bookings list filter on.
           */
          name: 'attendanceDisputed',
          label: 'Disputed',
          type: 'checkbox',
          defaultValue: false,
          index: true,
          access: { create: () => false, update: () => false },
          admin: {
            readOnly: true,
            description: 'The guest and the venue disagree. Settle it with "Team decision" below.',
            // "Needs review" in the bookings list instead of true / false.
            components: { Cell: '/components/admin/ListCells#DisputedCell' },
          },
        },
        {
          /**
           * The team's decision where the guest and the venue disagreed. It is
           * what billing and the passport follow from then on: "the guest is
           * right" bills a visit the venue marked a no-show, and stamps it.
           */
          name: 'attendanceVerdict',
          label: 'Team decision',
          type: 'select',
          options: ATTENDANCE_VERDICTS.map((value) => ({
            label: value === 'guest' ? 'The guest is right' : 'The venue is right',
            value,
          })),
          // Readable by whoever can read the booking - the guest's passport
          // follows it - and set by staff only.
          access: { create: () => false, update: isStaffFieldLevel },
          admin: {
            description:
              'Only when the guest and the venue disagree, on the visit or on what was spent. "The guest is right" bills the visit on the amount on the booking; the stamp follows the guest\'s answer if they gave one.',
          },
        },
      ],
    },

    /**
     * What the guest spent, which the commission is taken of (core/booking-fees).
     *
     * The venue enters it when it marks the visit as done; the guest gives a
     * rough figure with their "Did you go?" answer. Where the two are far
     * apart the booking is disputed like any other disagreement above.
     * Neither figure is shown to the guest.
     */
    {
      type: 'collapsible',
      label: 'What the guest spent',
      admin: { position: 'sidebar', initCollapsed: false },
      fields: [
        {
          name: 'amount',
          label: 'Amount, as the venue says (USD)',
          type: 'number',
          min: 0,
          access: {
            read: isStaffOrOwnerFieldLevel,
            create: isStaffFieldLevel,
            update: ownerUntilConfirmed,
          },
          admin: {
            step: 0.01,
            description:
              'The bill or the stay, entered by the venue when it marks the visit as done. The commission is taken of this.',
          },
        },
        {
          // For a nightlife package (22 December 2026) or a stay (24 December
          // 2026): why the bill is not the booked price. Kept right by guardBookingWrite.
          name: 'billChangeReason',
          label: 'Why the bill is not the booked price',
          type: 'select',
          options: [
            { label: 'Package not taken', value: 'no-package' },
            { label: 'Different number of guests', value: 'guest-count' },
            { label: 'Package or extras changed', value: 'package-changed' },
            { label: 'Ordered more', value: 'ordered-more' },
            { label: 'Other', value: 'other' },
          ],
          access: {
            read: isStaffOrOwnerFieldLevel,
            create: isStaffFieldLevel,
            update: ownerUntilConfirmed,
          },
          admin: {
            condition: (data) => fixedBillFor(data) !== null,
            description:
              'Given by the venue when the bill differs from the booked price. The booked price is under Price. Filter the list on this field to find every changed bill.',
          },
        },
        {
          name: 'billChangeNote',
          label: 'What changed, in the words of the venue',
          type: 'text',
          maxLength: MAX_BILL_CHANGE_NOTE,
          access: {
            read: isStaffOrOwnerFieldLevel,
            create: isStaffFieldLevel,
            update: ownerUntilConfirmed,
          },
          admin: {
            condition: (data) => data?.billChangeReason === 'other',
            description: 'Only for "Other". The guest sees it.',
          },
        },
        {
          name: 'amountEnteredAt',
          label: 'Entered on',
          type: 'date',
          access: {
            read: isStaffOrOwnerFieldLevel,
            create: () => false,
            update: () => false,
          },
          admin: {
            readOnly: true,
            date: { pickerAppearance: 'dayAndTime', displayFormat: 'd MMM yyyy, HH:mm' },
          },
        },
        {
          /**
           * The guest's receipt, when they sent one (collections/Receipts).
           * The guest sees their own, the team every one; a venue does not, as
           * it can carry the guest's card digits. Set by the upload route with
           * access overridden, or by staff.
           */
          name: 'receipt',
          type: 'upload',
          relationTo: 'receipts',
          access: {
            read: ({ req }) =>
              isStaffUser(req.user) ||
              (req.user as { collection?: string } | null)?.collection === CUSTOMER_COLLECTION,
            create: isStaffFieldLevel,
            update: isStaffFieldLevel,
          },
          admin: {
            description: 'The receipt the guest sent, if any. Private to the guest and the team.',
          },
        },
        {
          /**
           * The receipt's total in dollars, which billing takes first
           * (core/billableAmount). Kept here, not read from the receipt each
           * time, so the dispute flag and the statements read one field; set by
           * hooks/stampReceiptAmount whenever the receipt or its total changes.
           */
          name: 'receiptAmount',
          label: 'Amount, on the receipt (USD)',
          type: 'number',
          min: 0,
          access: { read: isStaffFieldLevel, create: () => false, update: () => false },
          admin: {
            readOnly: true,
            step: 0.01,
            description:
              'From the receipt the guest sent, converted from LBP at the pounds rate in Settings. Billed first. Correct it on the receipt itself.',
          },
        },
        {
          name: 'guestAmount',
          label: 'Amount, as the guest says (USD)',
          type: 'number',
          min: 0,
          access: { read: isStaffFieldLevel, create: () => false, update: isStaffFieldLevel },
          admin: {
            step: 0.01,
            description:
              'Roughly, from the answer the guest gave to "Did you go?". Used when the venue gave none, or when the team sides with the guest.',
          },
        },
      ],
    },
  ],
}
