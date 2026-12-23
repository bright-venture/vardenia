import type { Field } from 'payload'
import {
  canHaveRoomTypes,
  canTakeBookings,
  isNightlifeListing,
  isRestaurantListing,
  isServiceListing,
  isWholePropertyStay,
} from '@vardenia/core'
import { isStaffFieldLevel, isStaffOrOwnerFieldLevel } from '../access/index'
import { kindsOf } from './kind-visibility'

/**
 * How a listing takes bookings.
 *
 * Staff-managed, like everything else about how a listing behaves. An owner
 * manages their bookings - confirming, cancelling, marking a no-show - but not
 * the rules those bookings are judged against. Capacity is the reason: it is the
 * number the availability check and the database trigger both read, so an owner
 * able to raise it could accept more covers than the room holds and the only
 * evidence would be a full restaurant and an angry customer.
 *
 * If that turns out to be too strict once real venues are using it, opening up
 * `capacity` and `maxPartySize` is a field-level access change and nothing else.
 * Starting closed is the direction that fails safely.
 *
 * Every value here has a default in lib/availability, so a listing with bookings
 * switched on and nothing else filled in behaves sensibly rather than refusing
 * everything.
 *
 * Restaurant booking (4 December 2026): a restaurant's owner may now switch
 * booking on or off and set the cancellation notice and how long a table is
 * held (core PARTNER_EDITABLE_BOOKING_KEYS). Access is therefore per field
 * rather than on the group: those three are open to staff and the owner,
 * everything else - auto-confirm and capacity above all - says staff-only
 * explicitly. Field access cannot see the kind of place, so which kind may
 * set what is hooks/guardPartnerListingWrite's: the notice at a restaurant,
 * hotel or guest house (Task 12b), the other two at a restaurant only, and
 * `booking` refused outright from the owner of any other listing. The guard
 * is the load-bearing half, as for every other field a partner edits; this
 * keeps the admin and the API in step with it. It also checks the notice's
 * 0-72 range itself: the condition below sees only the request body on an
 * owner's save, so Payload skips this field's validate there (Task 12b fix).
 */

/** A booking rule the team keeps, whoever asks. */
const staffOnly = { create: isStaffFieldLevel, update: isStaffFieldLevel }

/** A booking setting the owner may change from the partner dashboard. */
const staffOrOwner = { update: isStaffOrOwnerFieldLevel }

/**
 * The restaurant settings (how long a table is held) show on a restaurant and
 * on a nightlife venue, which takes the restaurant's settings (18 December
 * 2026), whether or not booking is on yet. Deliberately not tied to `enabled`: Payload skips the validation of
 * a field whose condition is false, so an owner could otherwise save any
 * number while booking is switched off.
 */
const onRestaurant = (data: Partial<{ subcategories: string[] }> | undefined): boolean =>
  isRestaurantListing(data?.subcategories ?? []) || isNightlifeListing(data?.subcategories ?? [])

/*
 * Which booking rules each kind of place reads (22 December 2026), so the
 * admin shows only those. Nothing is removed: a rule left out of the form
 * keeps its stored value. Today only restaurants, nightlife, hotels and
 * getaways take bookings.
 *
 * - capacity: only a hotel (and only one with no room types yet). Restaurants
 *   and nightlife have none, a guest house is one stay at a time, and a hotel
 *   with room types counts each room type's own rooms;
 * - minimum nights: only a hotel. A guest house sets its own in the Stay tab;
 * - longest booking: a hotel and a guest house (its owner's "Longest stay");
 * - party sizes: not at a hotel or a guest house, whose stays are counted in
 *   nights and the guests the room types or the stay's own cap allow.
 * Restaurants and nightlife apply neither duration: the end is the listing's
 * rule (how long a table is held), not the guest's choice.
 */
const isHotel = (data: unknown): boolean => canHaveRoomTypes(kindsOf(data))
const isStay = (data: unknown): boolean => {
  const kinds = kindsOf(data)
  return canHaveRoomTypes(kinds) || isWholePropertyStay(kinds)
}

/**
 * The cancellation notice shows at a restaurant, a hotel, a guest house
 * (core isServiceListing, Task 12b) and a nightlife venue, for the same reason: shown means
 * validated, and the owner of any of the three may set it.
 */
const onService = (data: Partial<{ subcategories: string[] }> | undefined): boolean =>
  isServiceListing(data?.subcategories ?? []) || isNightlifeListing(data?.subcategories ?? [])

export const bookingRulesField: Field = {
  name: 'booking',
  type: 'group',
  admin: {
    description: 'Only fill this in once the business has agreed to take bookings through us.',
  },
  fields: [
    {
      name: 'enabled',
      type: 'checkbox',
      defaultValue: false,
      // The admin's switch only (7 December 2026): an owner sees whether
      // booking is on but never turns it on or off.
      access: staffOnly,
      admin: {
        description:
          'Off means the listing shows contact details only. Nothing else here applies until this is on. Only hotels, getaways, restaurants, nightlife, guided tours, activities, event planners, car rental, airport transfers and private drivers can take bookings.',
      },
      /*
       * Pools, cafes, festivals, historic sites, gyms and malls are
       * listed and advertised, never booked. Refused here rather than hidden, so
       * a listing that moves from Restaurants to Cafes is told why its booking
       * switch no longer saves instead of silently losing it. See core/taxonomy.
       */
      validate: (value: unknown, { data }: { data: Partial<{ subcategories: string[] }> }) =>
        value !== true || canTakeBookings(data?.subcategories ?? [])
          ? true
          : 'This kind of place is listed only and cannot take bookings. Choose a bookable kind of place first, or turn booking off.',
    },

    {
      name: 'capacity',
      type: 'number',
      min: 1,
      defaultValue: 1,
      // Staff only: the number the database trigger enforces.
      access: staffOnly,
      admin: {
        condition: (data, siblings) => siblings?.enabled === true && isHotel(data),
        description:
          'How many bookings may overlap at once. Enforced in the database. Only for a hotel with no room types yet: with room types, each has its own rooms and open dates (Rooms tab).',
      },
      /*
       * A guest house is one property (Task 6): one stay at a time. The
       * booking check counts it as 1 whatever is stored (lib/stay-booking),
       * and this keeps the stored number - the one the database trigger reads
       * - at 1 too, so the guarantee and the check agree.
       */
      validate: (value: unknown, { data }: { data?: Partial<{ subcategories: string[] }> }) => {
        if (value === null || value === undefined) return true
        if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) {
          return 'Capacity is a number, 1 or more.'
        }
        return isWholePropertyStay(data?.subcategories) && value !== 1
          ? 'A guest house is booked as a whole property, one stay at a time: its capacity is 1.'
          : true
      },
    },

    {
      type: 'row',
      fields: [
        {
          name: 'minPartySize',
          type: 'number',
          // Owner-editable since 9 December 2026 (core
          // PARTNER_EDITABLE_BOOKING_KEYS); range checked in the partner guard.
          access: staffOrOwner,
          min: 1,
          defaultValue: 1,
          admin: {
            width: '50%',
            condition: (data, siblings) => siblings?.enabled === true && !isStay(data),
          },
        },
        {
          name: 'maxPartySize',
          type: 'number',
          // Owner-editable since 9 December 2026 (core
          // PARTNER_EDITABLE_BOOKING_KEYS); range checked in the partner guard.
          access: staffOrOwner,
          min: 1,
          defaultValue: 8,
          admin: {
            width: '50%',
            condition: (data, siblings) => siblings?.enabled === true && !isStay(data),
          },
        },
      ],
    },

    {
      type: 'row',
      fields: [
        {
          name: 'leadTimeMinutes',
          type: 'number',
          // The owner of any of the three services may set it too (core
          // PARTNER_EDITABLE_BOOKING_KEYS); its 0-1440 range is checked in
          // hooks/guardPartnerListingWrite, not here, so staff keep their reach.
          access: staffOrOwner,
          min: 0,
          defaultValue: 60,
          admin: {
            width: '50%',
            condition: (_, siblings) => siblings?.enabled === true,
            description: 'Minimum notice. 0 means walk-ins welcome.',
          },
        },
        {
          name: 'maxAdvanceDays',
          type: 'number',
          // Owner-editable since 9 December 2026 (core
          // PARTNER_EDITABLE_BOOKING_KEYS); range checked in the partner guard.
          access: staffOrOwner,
          min: 1,
          defaultValue: 180,
          admin: {
            width: '50%',
            condition: (_, siblings) => siblings?.enabled === true,
            description: 'How far ahead the calendar is open.',
          },
        },
      ],
    },

    {
      type: 'row',
      fields: [
        {
          name: 'minDurationMinutes',
          label: 'Minimum nights (in minutes)',
          type: 'number',
          access: staffOnly,
          min: 1,
          defaultValue: 60,
          admin: {
            width: '50%',
            condition: (data, siblings) => siblings?.enabled === true && isHotel(data),
            description:
              'The fewest nights a guest may book, in minutes: 1440 is one night, 2880 two nights. Under a day means one night.',
          },
        },
        {
          name: 'maxDurationMinutes',
          type: 'number',
          // A guest house owner sets it as "Longest stay" since 10 December
          // 2026 (core STAY_ONLY_BOOKING_KEYS); checked in the partner guard.
          access: staffOrOwner,
          min: 1,
          defaultValue: 240,
          admin: {
            width: '50%',
            condition: (data, siblings) => siblings?.enabled === true && isStay(data),
            description: 'Longest single booking. A hotel needs this in the thousands.',
          },
        },
      ],
    },

    {
      /**
       * When a stay starts and ends on the day (17 November 2026).
       *
       * Hotels use check-in and check-out times, not opening hours: a room
       * booking runs from check-in on the first day to check-out on the last,
       * and its nights are what count against the room types. Only read for a
       * listing that has room types; every other stay keeps 15:00 and 11:00
       * (lib/booking-form CHECK_IN and CHECK_OUT).
       */
      type: 'row',
      admin: {
        // For hotels, guest houses (whole-property stays, Task 6), and any
        // listing that sells nights. Partners can also set these from their
        // Rooms tab (hotels).
        condition: (data, siblings) =>
          siblings?.enabled === true &&
          (canHaveRoomTypes((data?.subcategories as string[]) ?? []) ||
            isWholePropertyStay((data?.subcategories as string[]) ?? []) ||
            Number(siblings?.minDurationMinutes ?? 0) >= 1440),
      },
      fields: [
        {
          name: 'checkInTime',
          label: 'Check-in from',
          type: 'text',
          // The owner may set it too since 10 December 2026 (core
          // STAY_ONLY_BOOKING_KEYS); hotels and guest houses only, checked in
          // hooks/guardPartnerListingWrite.
          access: staffOrOwner,
          defaultValue: '15:00',
          validate: (value: unknown) =>
            !value || /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value))
              ? true
              : 'Use 24-hour time, like 15:00.',
        },
        {
          name: 'checkOutTime',
          label: 'Check-out until',
          type: 'text',
          access: staffOrOwner,
          defaultValue: '11:00',
          validate: (value: unknown) =>
            !value || /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value))
              ? true
              : 'Use 24-hour time, like 11:00.',
        },
      ],
    },

    /*
     * Restaurant booking (4 December 2026). Both are the owner's to set from
     * the partner dashboard. The cancellation notice applies at a restaurant,
     * a hotel and a guest house (Task 12b, core isServiceListing); how long a
     * table is held at a restaurant only (core isRestaurantListing). The admin
     * shows each where it applies, and hooks/guardPartnerListingWrite refuses
     * it from any other owner. Empty means not set: no notice.
     */
    {
      type: 'row',
      admin: {
        condition: (data) => onService(data),
      },
      fields: [
        {
          name: 'cancellationNoticeHours',
          label: 'Cancellation notice (hours)',
          type: 'number',
          min: 0,
          max: 72,
          access: staffOrOwner,
          admin: {
            width: '50%',
            description:
              'How many hours before the booking (check-in for a stay) a guest may still cancel an accepted booking online. Whole hours, 0 to 72. Empty or 0: no limit (a restaurant or nightlife booking closes when it starts).',
          },
          validate: (value: unknown) =>
            value === null ||
            value === undefined ||
            (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 72)
              ? true
              : 'The cancellation notice is a whole number of hours, 0 to 72.',
        },
        {
          name: 'durationMode',
          label: 'Table held for',
          type: 'select',
          options: [
            { label: '2 hours', value: '2h' },
            { label: 'Open (no end time)', value: 'open' },
          ],
          access: staffOrOwner,
          admin: {
            width: '50%',
            description:
              'How long a table is kept for one booking, never past closing time. Restaurants and nightlife.',
            condition: (data) => onRestaurant(data),
          },
        },
      ],
    },

    {
      // How close to closing time a table may still be asked for (22 December
      // 2026, core lastBookingOf). Read from the opening hours; a listing
      // without hours has no last booking.
      name: 'lastBookingMinutes',
      label: 'Last booking',
      type: 'select',
      defaultValue: '60',
      options: [
        { label: '30 minutes before closing', value: '30' },
        { label: '1 hour before closing', value: '60' },
        { label: '1 hour 30 minutes before closing', value: '90' },
        { label: '2 hours before closing', value: '120' },
      ],
      access: staffOrOwner,
      admin: {
        description: 'Guests cannot book a table later than this. Restaurants and nightlife.',
        condition: (data) => onRestaurant(data),
      },
    },
  ],
}
