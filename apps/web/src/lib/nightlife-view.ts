/**
 * What a venue (or the team) reads on a nightlife request (17 December 2026):
 * the event night, the table type, smoking, the occasion, and the priced
 * lines the guest saw. Read straight off the booking's own `nightlife` and
 * `price` groups, never recomputed: the figures are the snapshot taken when
 * the request was made.
 *
 * Null for any booking with no nightlife content, so every other kind of
 * booking renders exactly as before.
 */
export interface NightlifeView {
  event: { name: string; type: string | null } | null
  tableName: string | null
  smoking: boolean
  occasion: string | null
  lines: { label: string; amount: number }[]
  total: number | null
}

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

export function nightlifeViewOf(booking: {
  nightlife?: unknown
  price?: unknown
}): NightlifeView | null {
  const group = record(booking.nightlife)
  if (!group) return null

  const eventName = text(group.eventName)
  const tableName = text(group.tableTypeName)
  const occasion = text(group.occasion)
  const hasPackage = text(group.packageId) !== null || text(group.extraId) !== null
  if (!eventName && !tableName && !occasion && !hasPackage) return null

  const price = record(booking.price)
  const lines = (Array.isArray(price?.lines) ? price.lines : []).flatMap((line) => {
    const item = record(line)
    return item && typeof item.label === 'string' && typeof item.amount === 'number'
      ? [{ label: item.label, amount: item.amount }]
      : []
  })

  return {
    event: eventName ? { name: eventName, type: text(group.eventType) } : null,
    tableName,
    smoking: group.smoking === true,
    occasion,
    lines,
    total: typeof price?.total === 'number' && lines.length > 0 ? price.total : null,
  }
}

/**
 * The rows of the venue's email for a nightlife request (18 December 2026),
 * in English like the rest of that email: night, table, priced lines, occasion.
 */
export function venueDetailsOf(view: NightlifeView): [string, string][] {
  return [
    ...(view.event ? ([['Night', view.event.name]] as [string, string][]) : []),
    ...(view.tableName
      ? ([['Table', view.smoking ? `${view.tableName} (smoking)` : view.tableName]] as [
          string,
          string,
        ][])
      : []),
    ...view.lines.map((line): [string, string] => [line.label, `$${line.amount}`]),
    ...(view.occasion ? ([['Occasion', view.occasion]] as [string, string][]) : []),
  ]
}
