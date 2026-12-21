import type { Field } from 'payload'
import {
  MAX_STAY_PACKAGES,
  MAX_STAY_SEASONS,
  STAY_MAX_CLEANING_NIGHTS,
  STAY_PACKAGE_UNITS,
  validPrice,
} from '@vardenia/core'

/**
 * A guest house, sold as a whole property (Task 6, 20 November 2026).
 *
 * Two public groups on the listing, managed by the owner from the partner
 * dashboard (core PARTNER_EDITABLE_FIELDS) and valid on getaways only. The
 * admin shows them in the Stay tab of a getaway; because Payload skips the
 * validation of a field the admin hides, the getaways-only rule itself is
 * hooks/guardKindFields, which runs on every save. The price rules are core
 * quoteStay; the booking rules (one stay at a time, minimum nights, guest cap)
 * are lib/stay-booking.
 */

/** A whole number at least `min`, or empty. */
const wholeNumber =
  (min: number, message: string) =>
  (value: unknown): true | string =>
    value === null || value === undefined || (Number.isInteger(value) && (value as number) >= min)
      ? true
      : message

const money = (value: unknown): true | string => validPrice(value)

/** A Beirut day, YYYY-MM-DD, as Closures store theirs. */
export const isoDay = (value: unknown): true | string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    ? true
    : 'Use a date like 2027-01-15.'

export const stayField: Field = {
  name: 'stay',
  label: 'Stay prices',
  type: 'group',
  admin: {
    description:
      'A guest house is booked as a whole property: one stay at a time (the listing capacity is 1), for nights. Prices in USD. Only for Getaways.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'nightlyPrice',
          label: 'Price per night (USD)',
          type: 'number',
          min: 0,
          validate: money,
          admin: { width: '50%', step: 0.01, description: 'For the whole property.' },
        },
        {
          name: 'extraGuestFee',
          label: 'Extra guest fee (USD)',
          type: 'number',
          min: 0,
          defaultValue: 0,
          validate: money,
          admin: {
            width: '50%',
            step: 0.01,
            description: 'Per guest above the included number, per night.',
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'includedGuests',
          label: 'Guests included',
          type: 'number',
          min: 1,
          validate: wholeNumber(1, 'The number of guests included is a whole number, 1 or more.'),
          admin: {
            width: '33%',
            step: 1,
            description: 'How many guests the nightly price covers.',
          },
        },
        {
          name: 'maxGuests',
          label: 'Most guests',
          type: 'number',
          min: 1,
          validate: (
            value: unknown,
            { siblingData }: { siblingData?: Record<string, unknown> },
          ) => {
            if (value === null || value === undefined) return true
            if (!Number.isInteger(value) || (value as number) < 1) {
              return 'The most guests is a whole number, 1 or more.'
            }
            const included = siblingData?.includedGuests
            return typeof included === 'number' && (value as number) < included
              ? 'The most guests cannot be below the number of guests included.'
              : true
          },
          admin: {
            width: '33%',
            step: 1,
            description: 'The hard limit. Leave empty for none.',
          },
        },
        {
          name: 'minNights',
          label: 'Minimum nights',
          type: 'number',
          min: 1,
          defaultValue: 1,
          validate: wholeNumber(1, 'The minimum nights is a whole number, 1 or more.'),
          admin: { width: '34%', step: 1 },
        },
      ],
    },
    // Weekend price, cleaning fee and cleaning nights (10 December 2026).
    {
      type: 'row',
      fields: [
        {
          name: 'weekendPrice',
          label: 'Weekend price per night (USD)',
          type: 'number',
          min: 0,
          validate: money,
          admin: {
            width: '33%',
            step: 0.01,
            description: 'On the weekend nights below. Empty: the price per night.',
          },
        },
        {
          name: 'cleaningFee',
          label: 'Cleaning fee (USD)',
          type: 'number',
          min: 0,
          validate: money,
          admin: { width: '33%', step: 0.01, description: 'Once per stay, on top.' },
        },
        {
          name: 'cleaningNights',
          label: 'Cleaning nights',
          type: 'number',
          min: 0,
          max: STAY_MAX_CLEANING_NIGHTS,
          defaultValue: 0,
          validate: (value: unknown) =>
            value === null ||
            value === undefined ||
            (Number.isInteger(value) &&
              (value as number) >= 0 &&
              (value as number) <= STAY_MAX_CLEANING_NIGHTS)
              ? true
              : `Cleaning nights are 0, 1 or ${STAY_MAX_CLEANING_NIGHTS}.`,
          admin: {
            width: '34%',
            step: 1,
            description: 'Nights kept free before and after each stay.',
          },
        },
      ],
    },
    /*
     * Which nights the weekend price applies to (14 December 2026), chosen by
     * the owner with seven boxes on the dashboard. Night numbers by arrival
     * day, 0 Sunday to 6 Saturday: "5,6" is Friday and Saturday nights, "5,6,0"
     * adds Sunday night. Empty means Friday and Saturday (core weekendNightsOf).
     */
    {
      name: 'weekendNights',
      label: 'Weekend nights',
      type: 'text',
      maxLength: 20,
      validate: (value: unknown) =>
        value === null ||
        value === undefined ||
        value === '' ||
        (typeof value === 'string' && /^[0-6](,[0-6]){0,6}$/.test(value.replace(/\s/g, '')))
          ? true
          : 'Night numbers 0 (Sunday) to 6 (Saturday), separated by commas, for example 5,6.',
      admin: {
        description:
          'Night numbers by arrival day, 0 Sunday to 6 Saturday, comma separated: 5,6 is Friday and Saturday nights; 5,6,0 adds Sunday night. Empty: Friday and Saturday.',
      },
    },
    {
      name: 'childrenCountAsGuests',
      label: 'Children count as guests',
      type: 'checkbox',
      defaultValue: true,
      admin: {
        description:
          'On: children count toward the guests included and the most guests. Off: only adults count.',
      },
    },
    {
      name: 'seasons',
      label: 'Seasons',
      type: 'array',
      maxRows: MAX_STAY_SEASONS,
      labels: { singular: 'Season', plural: 'Seasons' },
      admin: {
        description:
          'Dated prices that replace the price per night, e.g. ski season. The first season that covers a night wins. Up to 10.',
      },
      fields: [
        { name: 'label', label: 'Name', type: 'text', maxLength: 60 },
        {
          type: 'row',
          fields: [
            {
              name: 'startsOn',
              label: 'First night',
              type: 'text',
              required: true,
              validate: isoDay,
              admin: { width: '25%', placeholder: 'YYYY-MM-DD' },
            },
            {
              name: 'endsOn',
              label: 'Last night',
              type: 'text',
              required: true,
              validate: (
                value: unknown,
                { siblingData }: { siblingData?: Record<string, unknown> },
              ) => {
                const day = isoDay(value)
                if (day !== true) return day
                const from = siblingData?.startsOn
                return typeof from === 'string' && (value as string) < from
                  ? 'A season cannot end before it starts.'
                  : true
              },
              admin: { width: '25%', placeholder: 'YYYY-MM-DD' },
            },
            {
              name: 'nightlyPrice',
              label: 'Price per night (USD)',
              type: 'number',
              required: true,
              min: 0,
              validate: (value: unknown) =>
                value === null || value === undefined ? 'Give the season a price.' : money(value),
              admin: { width: '25%', step: 0.01 },
            },
            {
              name: 'weekendPrice',
              label: 'Weekend price (USD)',
              type: 'number',
              min: 0,
              validate: money,
              admin: { width: '25%', step: 0.01, description: 'Optional.' },
            },
          ],
        },
      ],
    },
    {
      name: 'packages',
      label: 'Packages',
      type: 'array',
      maxRows: MAX_STAY_PACKAGES,
      labels: { singular: 'Package', plural: 'Packages' },
      admin: {
        description:
          'Optional offers that replace the nightly price, e.g. "Weekend with breakfast". The extra guest fee still applies. Up to 10.',
      },
      fields: [
        { name: 'label', type: 'text', required: true, localized: true, maxLength: 120 },
        { name: 'description', type: 'textarea', localized: true, maxLength: 1000 },
        {
          type: 'row',
          fields: [
            {
              name: 'price',
              label: 'Price (USD)',
              type: 'number',
              required: true,
              min: 0,
              validate: (value: unknown) =>
                value === null || value === undefined ? 'Give the package a price.' : money(value),
              admin: { width: '34%', step: 0.01 },
            },
            {
              name: 'unit',
              type: 'select',
              required: true,
              defaultValue: 'per-stay',
              options: STAY_PACKAGE_UNITS.map((value) => ({
                value,
                label:
                  value === 'per-night'
                    ? 'Per night'
                    : value === 'per-stay'
                      ? 'Per stay'
                      : 'Per person per night',
              })),
              admin: { width: '33%' },
            },
            {
              name: 'active',
              type: 'checkbox',
              defaultValue: true,
              admin: { width: '33%', description: 'Off hides it from guests.' },
            },
          ],
        },
        // Rules (10 December 2026), each optional; empty means no rule.
        {
          type: 'row',
          fields: [
            {
              name: 'nights',
              label: 'Exactly this many nights',
              type: 'number',
              min: 1,
              admin: { width: '25%', step: 1, description: 'Optional.' },
            },
            {
              name: 'arrivalDay',
              label: 'Arrival day (0 Sunday to 6 Saturday)',
              type: 'number',
              min: 0,
              max: 6,
              admin: { width: '25%', step: 1, description: 'Optional.' },
            },
            {
              name: 'availableFrom',
              label: 'Offered from (YYYY-MM-DD)',
              type: 'text',
              validate: (value: unknown) =>
                value === null || value === undefined || value === '' ? true : isoDay(value),
              admin: { width: '25%', description: 'Optional.' },
            },
            {
              name: 'availableTo',
              label: 'Offered until (YYYY-MM-DD)',
              type: 'text',
              validate: (value: unknown) =>
                value === null || value === undefined || value === '' ? true : isoDay(value),
              admin: { width: '25%', description: 'Optional.' },
            },
          ],
        },
      ],
    },
  ],
}

const FEATURE_LABELS = [
  ['musicAllowed', 'Music allowed'],
  ['eventsHosted', 'Events hosted'],
  ['partiesAllowed', 'Parties allowed'],
  ['gardenAccess', 'Garden access'],
  ['barbecue', 'Barbecue'],
  ['pool', 'Pool'],
] as const

export const featuresField: Field = {
  name: 'features',
  label: 'Guest house features',
  type: 'group',
  admin: { description: 'Optional. Tick what the property offers. Only for Getaways.' },
  fields: [
    {
      type: 'row',
      fields: FEATURE_LABELS.map(([name, label]) => ({
        name,
        label,
        type: 'checkbox' as const,
      })),
    },
  ],
}
