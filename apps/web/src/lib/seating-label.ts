import { seatingAreaKindOf, seatingAreasOf, type SeatingAreaKey } from '@vardenia/core'

/**
 * What to call a booking's seating area on a card (QA CORE-B1): the name the
 * listing gave the area, else the translated standard name of its kind, else
 * the key as stored. `key` is the booking's `areaId`, or its `area` (kind) for
 * a booking made before a kind could be listed more than once. Null when the
 * booking has none.
 */
export function seatingAreaLabel(
  listing: unknown,
  key: string | null | undefined,
  names: Partial<Record<SeatingAreaKey, string>>,
): string | null {
  if (!key) return null
  const kind = seatingAreaKindOf(key)
  if (typeof listing === 'object' && listing !== null) {
    const areas = seatingAreasOf(listing as Parameters<typeof seatingAreasOf>[0])
    const custom = areas.find((area) => area.key === key)?.label
    if (custom) return custom
    // Same-kind areas of one listing: a second one without a name still reads as its kind.
  }
  return (kind ? names[kind] : undefined) ?? key
}
