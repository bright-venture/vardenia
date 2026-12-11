import type { Field } from 'payload'
import { MAX_SEATING_AREAS, SEATING_SETTINGS } from '@vardenia/core'

/**
 * Restaurant seating areas (Task 8, 20 November 2026; core/seating).
 *
 * Public, managed by the owner from the partner dashboard (core
 * PARTNER_EDITABLE_FIELDS), valid on restaurants only. The admin shows it in
 * the Seating tab of a restaurant; because Payload skips the validation of a
 * field the admin hides, the restaurants-only and one-row-per-area rules are
 * hooks/guardKindFields, which runs on every save, and removing or shrinking an
 * area under upcoming bookings is refused by hooks/protectSeatingAreaBookings.
 *
 * Each row is one area: indoor or outdoor, smoking or not (the area key is
 * derived from those two, e.g. `outdoor-smoking`). A guest booking at a
 * listing with areas picks one.
 *
 * Restaurant booking (4 December 2026, plan Task 4): a restaurant has no
 * capacity, the owner confirms or declines each request, so the number of
 * tables is no longer asked for, checked or shown. The column stays and keeps
 * the numbers entered before; it is hidden and optional. Removing an area no
 * longer has to wait for its bookings (hooks/protectSeatingAreaBookings).
 */
export const seatingAreasField: Field = {
  name: 'seatingAreas',
  label: 'Seating areas',
  type: 'array',
  maxRows: MAX_SEATING_AREAS,
  labels: { singular: 'Seating area', plural: 'Seating areas' },
  admin: {
    description:
      'Optional. When set, guests choose an area when they book. As many areas as you need, including several indoor or several outdoor ones; give each a name.',
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'setting',
          type: 'select',
          required: true,
          options: SEATING_SETTINGS.map((value) => ({
            label: value === 'indoor' ? 'Indoor' : 'Outdoor',
            value,
          })),
          admin: { width: '50%' },
        },
        {
          name: 'smoking',
          label: 'Smoking',
          type: 'checkbox',
          defaultValue: false,
          admin: { width: '50%' },
        },
        {
          // Kept for the numbers entered before Task 4; no longer used.
          name: 'tables',
          label: 'Tables',
          type: 'number',
          admin: { hidden: true },
        },
      ],
    },
    {
      name: 'label',
      type: 'text',
      localized: true,
      maxLength: 80,
      admin: { description: 'Optional name shown to guests, e.g. "Garden terrace".' },
    },
  ],
}
