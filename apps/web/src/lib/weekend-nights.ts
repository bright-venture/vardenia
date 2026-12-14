import { weekendNightsOf } from '@vardenia/core/stay'

/**
 * The weekend nights as words in the reader's language, "Friday, Saturday and
 * Sunday" (14 December 2026): for the guest's price line and the owner's
 * season summary. Monday first, Sunday last, as an owner reads a week.
 * `tag` is a BCP 47 tag (lib/beirut dateLocale).
 */
export function weekendNightsWords(
  nights: string | readonly number[] | null | undefined,
  tag: string,
): string {
  const order = (n: number) => (n + 6) % 7
  const names = [...weekendNightsOf(nights)]
    .sort((a, b) => order(a) - order(b))
    .map((night) =>
      // 13 December 2026 is a Sunday.
      new Intl.DateTimeFormat(tag, { weekday: 'long', timeZone: 'UTC' }).format(
        new Date(Date.UTC(2026, 11, 13 + night)),
      ),
    )
  return new Intl.ListFormat(tag, { style: 'long', type: 'conjunction' }).format(names)
}
