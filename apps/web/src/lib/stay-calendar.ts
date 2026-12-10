import { addDays } from './beirut'

/**
 * The days of a month for a Monday-first calendar grid, with blanks before
 * the 1st (10 December 2026, components/booking/StayCalendar). Pure.
 */
export function monthGrid(month: string): (string | null)[] {
  const [year, monthNumber] = month.split('-').map(Number) as [number, number]
  const first = `${month}-01`
  // getUTCDay: 0 Sunday … 6 Saturday; Monday first means Sunday sits last.
  const offset = (new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() + 6) % 7
  const length = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  return [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length }, (_, i) => addDays(first, i)),
  ]
}

/** Whether any night of the stay starting `checkIn` is taken. */
export function stayClash(taken: ReadonlySet<string>, checkIn: string, nights: number): boolean {
  if (!checkIn) return false
  for (let i = 0; i < nights; i++) if (taken.has(addDays(checkIn, i))) return true
  return false
}
