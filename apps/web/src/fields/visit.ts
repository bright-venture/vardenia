import type { Field, GroupField } from 'payload'
import {
  GOVERNORATES,
  EVENT_TYPES,
  MAX_ACTIVITY_OFFERS,
  activityLevelOptions,
  activityTypeOptions,
  tourLanguageOptions,
  visitFieldsFor,
  type VisitField,
} from '@vardenia/core'
import { isoDay } from './stay'
import { hasValue, kindsOf } from './kind-visibility'

/**
 * Visit details (15 December 2026): festival dates, line-up and tickets; a
 * tour's meeting point, departures, duration, languages, group size and what
 * is included; an activity's kinds and price list; the season of a pool,
 * a historic site or an activity. Which of them a listing states follows its
 * kind of place (core visitFieldsFor); the partner sets them in Listing
 * details and the listing page shows them under Visit details.
 */

const DAYS = [
  { label: 'Monday', value: 'mon' },
  { label: 'Tuesday', value: 'tue' },
  { label: 'Wednesday', value: 'wed' },
  { label: 'Thursday', value: 'thu' },
  { label: 'Friday', value: 'fri' },
  { label: 'Saturday', value: 'sat' },
  { label: 'Sunday', value: 'sun' },
]

const hhmm = (value: unknown): true | string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
    ? true
    : 'Use a 24-hour time, like 09:30.'

const httpsLink = (value: unknown): true | string => {
  if (value === null || value === undefined || value === '') return true
  try {
    const url = new URL(String(value))
    return url.protocol === 'https:' || url.protocol === 'http:' ? true : 'Use a web link.'
  } catch {
    return 'Use a full web link, starting with https://.'
  }
}

const month = (name: string, label: string): Field => ({
  name,
  label,
  type: 'number',
  min: 1,
  max: 12,
  admin: { width: '25%', description: '1 is January, 12 is December.' },
})

const visitGroup: GroupField = {
  name: 'visit',
  label: 'Visit details',
  type: 'group',
  admin: {
    description:
      'Festivals: dates (each with its own line-up and ticket types if needed), line-up, tickets. Tours: meeting point, departures, duration, languages, group size, what is included. Activities: kinds of activity, price list, season. Pools and historic sites: season. Nightlife: event nights. Services: the service, regions served, languages spoken.',
  },
  fields: [
    {
      name: 'festivalDates',
      label: 'Festival dates',
      type: 'array',
      labels: { singular: 'Edition', plural: 'Editions' },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'startsOn',
              label: 'First day',
              type: 'text',
              required: true,
              validate: isoDay,
              admin: { width: '25%', placeholder: 'YYYY-MM-DD' },
            },
            {
              name: 'endsOn',
              label: 'Last day',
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
                  ? 'An edition cannot end before it starts.'
                  : true
              },
              admin: { width: '25%', placeholder: 'YYYY-MM-DD' },
            },
          ],
        },
        {
          // Several kinds of ticket per edition (15 December 2026): for
          // information only, visitors buy through the ticket link.
          name: 'tickets',
          label: 'Tickets',
          type: 'array',
          maxRows: 10,
          labels: { singular: 'Ticket', plural: 'Tickets' },
          admin: {
            description:
              'Each kind of ticket and its price in US dollars, for example General admission, VIP, Full pass.',
          },
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'name',
                  label: 'Ticket',
                  type: 'text',
                  required: true,
                  maxLength: 60,
                  admin: { width: '50%' },
                },
                {
                  name: 'price',
                  label: 'Price (US dollars)',
                  type: 'number',
                  required: true,
                  min: 0.01,
                  admin: { width: '25%' },
                },
              ],
            },
          ],
        },
        {
          name: 'lineup',
          label: 'Line-up of this edition',
          type: 'textarea',
          maxLength: 2000,
          admin: { description: 'Blank uses the listing line-up.' },
        },
      ],
    },
    { name: 'lineup', label: 'Line-up', type: 'textarea', maxLength: 2000 },
    { name: 'ticketUrl', label: 'Ticket link', type: 'text', validate: httpsLink },
    { name: 'meetingPoint', label: 'Meeting point', type: 'text', maxLength: 200 },
    {
      name: 'departures',
      label: 'Departures',
      type: 'array',
      labels: { singular: 'Departure', plural: 'Departures' },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'day', type: 'select', required: true, options: DAYS, admin: { width: '25%' } },
            {
              name: 'time',
              type: 'text',
              required: true,
              validate: hhmm,
              admin: { width: '25%', placeholder: '09:30' },
            },
          ],
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'durationHours',
          label: 'Duration (hours)',
          type: 'number',
          min: 0.5,
          max: 240,
          admin: { width: '25%' },
        },
        {
          name: 'maxGroupSize',
          label: 'Largest group',
          type: 'number',
          min: 1,
          max: 500,
          admin: { width: '25%' },
        },
      ],
    },
    {
      name: 'languages',
      label: 'Languages',
      type: 'select',
      hasMany: true,
      options: tourLanguageOptions,
    },
    { name: 'included', label: 'What is included', type: 'textarea', maxLength: 1000 },
    {
      name: 'eventNights',
      label: 'Event nights',
      type: 'array',
      labels: { singular: 'Event night', plural: 'Event nights' },
      admin: { description: 'Nightlife: a themed night every week, or one night on a date.' },
      fields: [
        { name: 'name', label: 'Name', type: 'text', required: true, maxLength: 80 },
        {
          type: 'row',
          fields: [
            {
              name: 'day',
              label: 'Every',
              type: 'select',
              options: DAYS,
              admin: { width: '25%', description: 'A weekly night.' },
            },
            {
              name: 'date',
              label: 'Or on',
              type: 'text',
              validate: (
                value: unknown,
                { siblingData }: { siblingData?: Record<string, unknown> },
              ) => {
                const hasDay = Boolean(siblingData?.day)
                if (value === null || value === undefined || value === '') {
                  return hasDay ? true : 'Choose a weekday or a date.'
                }
                if (hasDay) return 'Choose a weekday or a date, not both.'
                return isoDay(value)
              },
              admin: { width: '25%', placeholder: 'YYYY-MM-DD' },
            },
          ],
        },
        {
          // Nightlife booking (17 December 2026): all optional.
          type: 'row',
          fields: [
            {
              name: 'type',
              label: 'Kind of night',
              type: 'select',
              options: EVENT_TYPES.map((value) => ({
                label: value
                  .split('-')
                  .map((w, i) => (i === 0 ? w[0]!.toUpperCase() + w.slice(1) : w))
                  .join(' '),
                value,
              })),
              admin: { width: '33%' },
            },
            {
              name: 'startTime',
              label: 'Starts at',
              type: 'text',
              validate: (value: unknown) =>
                value === null || value === undefined || value === '' ? true : hhmm(value),
              admin: { width: '33%', placeholder: 'HH:MM' },
            },
            {
              name: 'closed',
              label: 'Bookings closed',
              type: 'checkbox',
              defaultValue: false,
              admin: { width: '33%' },
            },
          ],
        },
        { name: 'details', label: 'Details', type: 'textarea', maxLength: 300 },
      ],
    },
    // When the kitchen and the bar stop serving (22 December 2026): one time
    // each, information for guests only. Booking never reads them.
    {
      type: 'row',
      fields: [
        {
          name: 'kitchenClosesAt',
          label: 'Kitchen closes at',
          type: 'text',
          validate: (value: unknown) => (value ? hhmm(value) : true),
          admin: {
            width: '50%',
            placeholder: '22:30',
            description: 'Shown to guests beside the opening hours. It does not change bookings.',
          },
        },
        {
          name: 'barClosesAt',
          label: 'Bar closes at',
          type: 'text',
          validate: (value: unknown) => (value ? hhmm(value) : true),
          admin: {
            width: '50%',
            placeholder: '22:30',
            description: 'Shown to guests beside the opening hours. It does not change bookings.',
          },
        },
      ],
    },
    { name: 'serviceType', label: 'Service', type: 'text', maxLength: 120 },
    {
      name: 'areaServed',
      label: 'Regions served',
      type: 'select',
      hasMany: true,
      options: GOVERNORATES.map((g) => ({ label: g.en, value: g.slug })),
    },
    {
      // Activities (16 December 2026): skydiving, scuba diving, horse riding...
      // shown as tags at the top of the listing.
      name: 'activityTypes',
      label: 'Kinds of activity',
      type: 'select',
      hasMany: true,
      options: activityTypeOptions,
    },
    {
      // Activities (16 December 2026): one line per thing they sell, each with
      // its own duration, level, minimum age and prices. Lines on the listing
      // page, not listings of their own.
      name: 'activityOffers',
      label: 'Price list',
      type: 'array',
      maxRows: MAX_ACTIVITY_OFFERS,
      labels: { singular: 'Line', plural: 'Lines' },
      admin: {
        description:
          'Activities: what they offer, for example Discovery dive or Tandem jump, with its price in US dollars.',
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'name',
              label: 'What',
              type: 'text',
              required: true,
              maxLength: 80,
              admin: { width: '50%' },
            },
            {
              name: 'activityType',
              label: 'Kind of activity',
              type: 'select',
              options: activityTypeOptions,
              admin: { width: '25%' },
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'durationHours',
              label: 'Duration (hours)',
              type: 'number',
              min: 0.25,
              max: 240,
              admin: { width: '25%' },
            },
            {
              name: 'minAge',
              label: 'Minimum age',
              type: 'number',
              min: 0,
              max: 99,
              admin: { width: '25%' },
            },
            {
              name: 'level',
              label: 'Level',
              type: 'select',
              options: activityLevelOptions,
              admin: { width: '25%' },
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'price',
              label: 'Price per person (US dollars)',
              type: 'number',
              required: true,
              min: 0.01,
              admin: { width: '25%' },
            },
            {
              name: 'childPrice',
              label: 'Child price (US dollars)',
              type: 'number',
              min: 0.01,
              admin: { width: '25%' },
            },
          ],
        },
      ],
    },
    { type: 'row', fields: [month('seasonFrom', 'Season from'), month('seasonTo', 'Season to')] },
  ],
}

/** The visit detail each named field belongs to (core visitFieldsFor). */
const DETAIL_OF: Record<string, VisitField> = {
  festivalDates: 'festivalDates',
  lineup: 'lineup',
  ticketUrl: 'ticketUrl',
  meetingPoint: 'meetingPoint',
  departures: 'departures',
  durationHours: 'durationHours',
  maxGroupSize: 'maxGroupSize',
  languages: 'languages',
  included: 'included',
  eventNights: 'eventNights',
  serviceType: 'serviceType',
  areaServed: 'areaServed',
  activityTypes: 'activityTypes',
  activityOffers: 'activityOffers',
  kitchenClosesAt: 'kitchenClosesAt',
  barClosesAt: 'barClosesAt',
  seasonFrom: 'season',
  seasonTo: 'season',
}

/**
 * Shows each visit detail only to the kinds of place that state it, as the
 * partner's Listing details form does; one that holds a value stays visible.
 * Rows are looked into one level (duration, group size, season); arrays are
 * not, so a price list line keeps all of its own fields.
 */
const gateByKind = (fields: Field[]): Field[] =>
  fields.map((field) => {
    if (field.type === 'row') return { ...field, fields: gateByKind(field.fields) }
    const name = 'name' in field ? field.name : undefined
    const detail = name ? DETAIL_OF[name] : undefined
    if (!name || !detail) return field
    return {
      ...field,
      admin: {
        ...field.admin,
        condition: (data: Record<string, unknown>, sibling: Record<string, unknown>) =>
          visitFieldsFor(kindsOf(data)).includes(detail) || hasValue(sibling?.[name]),
      },
    } as Field
  })

export const visitField: Field = {
  ...visitGroup,
  admin: {
    ...visitGroup.admin,
    // The whole block goes when none of its details apply and none is filled.
    condition: (data: Record<string, unknown>) =>
      visitFieldsFor(kindsOf(data)).length > 0 || hasValue(data?.visit),
  },
  fields: gateByKind(visitGroup.fields),
}
