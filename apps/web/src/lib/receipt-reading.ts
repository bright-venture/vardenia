/**
 * The vocabulary of a stored receipt's "reading" (collections/Receipts).
 *
 * Receipts are no longer accepted and nothing reads a photo any more (visit
 * confirmation, 8 December 2026: the venue enters the bill and the guest scans).
 * Receipts already stored keep the reading that was made when they were sent, and
 * the Receipts collection and the admin screens still show it, so these lists
 * and labels stay. The reader, the seal and the Anthropic call are gone.
 */

export const READING_PLACES = ['yes', 'no', 'unclear'] as const
export type ReadingPlace = (typeof READING_PLACES)[number]

export const READING_CURRENCIES = ['USD', 'LBP'] as const
export type ReadingCurrency = (typeof READING_CURRENCIES)[number]

export const READING_CONCERNS = ['amount', 'date', 'place', 'unreadable', 'number'] as const
export type ReadingConcern = (typeof READING_CONCERNS)[number]

/** What each concern means, for the team: the admin field and the dispute email. */
export const CONCERN_LABELS: Record<ReadingConcern, string> = {
  amount: 'The guest sent another total than the one read',
  date: 'The printed date is not the visit',
  place: 'Another business name is on it',
  unreadable: 'No total could be read',
  number: 'No receipt number could be read, so it was not checked for a repeat',
}
