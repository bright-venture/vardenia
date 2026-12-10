/**
 * The Event Staff event types (stored values) and their English names, as the
 * guest's form shows them. Used by the admin and the team email, which showed
 * the raw value ("corporate") until QA on 10 December 2026.
 */
export const EVENT_TYPES = ['wedding', 'private-dinner', 'corporate', 'other'] as const

export const EVENT_TYPE_LABELS: Record<(typeof EVENT_TYPES)[number], string> = {
  wedding: 'Wedding',
  'private-dinner': 'Private dinner',
  corporate: 'Corporate event',
  other: 'Other',
}

/** The English name of a stored event type; an unknown value is shown as it is. */
export const eventTypeLabel = (value: unknown): string =>
  EVENT_TYPE_LABELS[value as (typeof EVENT_TYPES)[number]] ?? String(value ?? '')
