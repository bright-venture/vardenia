export type StaffSelection = 'hostesses' | 'waiters' | 'both'

export function isStaffSelection(value: unknown): value is StaffSelection {
  return value === 'hostesses' || value === 'waiters' || value === 'both'
}

// Headcounts are optional. Older single-role requests have neither count.
export function validStaffCount(value: unknown): boolean {
  return (
    value == null ||
    (typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 5000)
  )
}

export function staffSummary(
  request: { role?: unknown; hostessCount?: unknown; waiterCount?: unknown },
  hostesses: string,
  waiters: string,
): string {
  const part = (name: string, count: unknown) =>
    typeof count === 'number' ? `${name} (${count})` : name
  const hostess = part(hostesses, request.hostessCount)
  const waiter = part(waiters, request.waiterCount)
  if (request.role === 'both') return `${hostess} · ${waiter}`
  return request.role === 'waiters' ? waiter : hostess
}
