/**
 * The Event Staff event types (stored values) and their English names, as the
 * guest's form shows them. Used by the admin and the team email, which showed
 * the raw value ("corporate") until QA on 10 December 2026.
 */
export const EVENT_TYPES = [
  'wedding',
  'gala',
  'private-party',
  'private-birthday',
  // Stored as 'private-dinner' since 18 November 2026; shown as Home Lunch/Dinner
  // from 14 December 2026, so earlier requests keep their value.
  'private-dinner',
  'corporate',
  'exhibition',
  'opening',
  'vip',
  'other',
] as const

export const EVENT_TYPE_LABELS: Record<(typeof EVENT_TYPES)[number], string> = {
  wedding: 'Wedding',
  gala: 'Gala',
  'private-party': 'Private Party',
  'private-birthday': 'Private Birthday',
  'private-dinner': 'Home Lunch/Dinner',
  corporate: 'Corporate event',
  exhibition: 'Exhibition',
  opening: 'Opening',
  vip: 'VIP Event',
  other: 'Other',
}

/** The English name of a stored event type; an unknown value is shown as it is. */
export const eventTypeLabel = (value: unknown): string =>
  EVENT_TYPE_LABELS[value as (typeof EVENT_TYPES)[number]] ?? String(value ?? '')
