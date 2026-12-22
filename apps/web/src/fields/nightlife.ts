import type { Field } from 'payload'
import {
  MAX_EVENT_NIGHTS,
  MAX_NIGHTLIFE_EXTRAS,
  MAX_NIGHTLIFE_PACKAGES,
  MAX_TABLE_TYPES,
  NIGHTLIFE_EXTRA_UNITS,
  NIGHTLIFE_PRICE_UNITS,
} from '@vardenia/core'

/**
 * Nightlife booking setup (17 December 2026; spec
 * docs/superpowers/specs/2026-12-17-nightlife-booking-design.md).
 *
 * What a nightlife venue sells: its table types, its packages (a bottle, an
 * open bar), its extras and its house rules. Event nights are not here: they
 * stay in `visit.eventNights`. Public, managed by the owner from the partner
 * dashboard, valid on nightlife listings only (hooks/guardKindFields).
 *
 * Names are plain text, not translated per language, like the event nights:
 * the venue writes them once in its own words.
 */

const unitOptions = (units: readonly string[]) =>
  units.map((value) => ({
    label: value === 'per-guest' ? 'Per guest' : value === 'per-table' ? 'Per table' : 'Each',
    value,
  }))

/** The "most" of a pair may not be below its "fewest", from any door (admin, API, partner form). */
const notBelow =
  (low: string, what: string) =>
  (value: unknown, { siblingData }: { siblingData?: unknown }) => {
    const fewest = (siblingData as Record<string, unknown> | undefined)?.[low]
    return typeof value === 'number' && typeof fewest === 'number' && value < fewest
      ? `The most ${what} cannot be below the fewest.`
      : true
  }

const price = (label: string): Field => ({
  name: 'price',
  label,
  type: 'number',
  required: true,
  min: 0,
  max: 100000,
  admin: { width: '33%', description: 'USD. Paid at the venue.' },
})

export const nightlifeField: Field = {
  name: 'nightlife',
  label: 'Nightlife booking',
  type: 'group',
  fields: [
    {
      name: 'tableTypes',
      label: 'Table types',
      type: 'array',
      maxRows: MAX_TABLE_TYPES,
      labels: { singular: 'Table type', plural: 'Table types' },
      admin: { description: 'Optional. When set, guests choose one, e.g. "Lounge seating".' },
      fields: [
        { name: 'name', type: 'text', required: true, maxLength: 80 },
        { name: 'note', type: 'text', maxLength: 200 },
        {
          type: 'row',
          fields: [
            { name: 'minSeats', type: 'number', min: 1, max: 500, admin: { width: '50%' } },
            {
              name: 'maxSeats',
              type: 'number',
              min: 1,
              max: 500,
              validate: notBelow('minSeats', 'seats'),
              admin: { width: '50%' },
            },
          ],
        },
      ],
    },
    {
      name: 'packages',
      label: 'Packages',
      type: 'array',
      maxRows: MAX_NIGHTLIFE_PACKAGES,
      labels: { singular: 'Package', plural: 'Packages' },
      admin: {
        description:
          'Optional. "Table only, menu pricing" is always offered; add the packages you sell.',
      },
      fields: [
        { name: 'name', type: 'text', required: true, maxLength: 80 },
        { name: 'description', type: 'text', maxLength: 200 },
        { name: 'drinks', label: 'Drinks and service window', type: 'textarea', maxLength: 500 },
        {
          type: 'row',
          fields: [
            price('Price'),
            {
              name: 'unit',
              type: 'select',
              required: true,
              defaultValue: 'per-table',
              options: unitOptions(NIGHTLIFE_PRICE_UNITS),
              admin: { width: '33%' },
            },
          ],
        },
        {
          type: 'row',
          fields: [
            { name: 'minGuests', type: 'number', min: 1, max: 500, admin: { width: '33%' } },
            {
              name: 'maxGuests',
              type: 'number',
              min: 1,
              max: 500,
              validate: notBelow('minGuests', 'guests'),
              admin: { width: '33%' },
            },
          ],
        },
        {
          name: 'nights',
          label: 'Only on these event nights',
          type: 'json',
          // A list of short ids, nothing else: this is public and an owner can reach it by the API.
          validate: (value: unknown) => {
            if (value === undefined || value === null) return true
            return Array.isArray(value) &&
              value.length <= MAX_EVENT_NIGHTS &&
              value.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 64)
              ? true
              : 'Event nights must be a short list of event night ids.'
          },
          admin: {
            description: 'Event night ids. Empty means every night. Set from the partner page.',
          },
        },
        {
          name: 'tableTypes',
          label: 'Only on these table types',
          type: 'json',
          // A list of short ids, nothing else: this is public and an owner can reach it by the API.
          validate: (value: unknown) => {
            if (value === undefined || value === null) return true
            return Array.isArray(value) &&
              value.length <= MAX_TABLE_TYPES &&
              value.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 64)
              ? true
              : 'Table types must be a short list of table type ids.'
          },
          admin: {
            description: 'Table type ids. Empty means every table type. Set from the partner page.',
          },
        },
        { name: 'active', type: 'checkbox', defaultValue: true },
      ],
    },
    {
      // Unticked, the booking form never mentions smoking (22 December 2026).
      name: 'smokingSection',
      label: 'Has a smoking section',
      type: 'checkbox',
      defaultValue: false,
      admin: { description: 'When ticked, guests can ask to sit in it.' },
    },
    {
      name: 'extras',
      label: 'Extras',
      type: 'array',
      maxRows: MAX_NIGHTLIFE_EXTRAS,
      labels: { singular: 'Extra', plural: 'Extras' },
      admin: { description: 'Optional add-ons; a guest picks one or none.' },
      fields: [
        { name: 'name', type: 'text', required: true, maxLength: 80 },
        {
          type: 'row',
          fields: [
            price('Price'),
            {
              name: 'unit',
              type: 'select',
              required: true,
              defaultValue: 'each',
              options: unitOptions(NIGHTLIFE_EXTRA_UNITS),
              admin: { width: '33%' },
            },
          ],
        },
        { name: 'active', type: 'checkbox', defaultValue: true },
      ],
    },
    {
      name: 'rules',
      label: 'House rules',
      type: 'group',
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'minAge',
              label: 'Minimum age',
              type: 'number',
              min: 0,
              max: 99,
              admin: { width: '33%' },
            },
            {
              name: 'holdMinutes',
              label: 'Late-arrival grace (minutes)',
              type: 'number',
              min: 0,
              max: 240,
              admin: { width: '33%' },
            },
          ],
        },
        { name: 'dressCode', label: 'Dress code', type: 'text', maxLength: 120 },
      ],
    },
  ],
}
