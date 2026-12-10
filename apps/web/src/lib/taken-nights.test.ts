import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import { takenNights, takenNightsOf } from './taken-nights'

// Beirut is UTC+2 in December.
const stay = (checkIn: string, checkOut: string) => ({
  start: `${checkIn}T13:00:00.000Z`,
  end: `${checkOut}T09:00:00.000Z`,
})

describe('takenNightsOf (10 December 2026)', () => {
  it('takes every night of a stay but not its check-out day', () => {
    expect(
      takenNightsOf([stay('2026-12-14', '2026-12-17')], [], '2026-12-10', '2027-01-10'),
    ).toEqual(['2026-12-14', '2026-12-15', '2026-12-16'])
  })

  it('takes each closed day, inclusive', () => {
    expect(
      takenNightsOf(
        [],
        [{ startsOn: '2026-12-24', endsOn: '2026-12-25' }],
        '2026-12-10',
        '2027-01-10',
      ),
    ).toEqual(['2026-12-24', '2026-12-25'])
  })

  it('merges, sorts and keeps only the window', () => {
    expect(
      takenNightsOf(
        [stay('2026-12-08', '2026-12-12'), stay('2026-12-20', '2026-12-21')],
        [{ startsOn: '2026-12-18T00:00:00.000Z', endsOn: '2026-12-20T00:00:00.000Z' }],
        '2026-12-10',
        '2026-12-31',
      ),
    ).toEqual(['2026-12-10', '2026-12-11', '2026-12-18', '2026-12-19', '2026-12-20'])
  })

  it('skips a stay with broken dates', () => {
    expect(takenNightsOf([{ start: 'x', end: 'y' }], [], '2026-12-10', '2026-12-31')).toEqual([])
  })
})

describe('takenNights', () => {
  it('reads only holding stays and closures from today, and returns dates only', async () => {
    const finds: Record<string, unknown>[] = []
    const payload = {
      find: vi.fn(async (args: Record<string, unknown>) => {
        finds.push(args)
        return args.collection === 'bookings'
          ? {
              docs: [
                { ...stay('2026-12-14', '2026-12-15'), reference: 'SECRET', status: 'pending' },
              ],
            }
          : { docs: [] }
      }),
    } as unknown as Payload
    const result = await takenNights(payload, 985, new Date('2026-12-10T10:00:00.000Z'))
    expect(result).toEqual({ from: '2026-12-10', to: '2027-12-11', nights: ['2026-12-14'] })
    expect(JSON.stringify(result)).not.toContain('SECRET')
    expect(finds[0]).toMatchObject({
      collection: 'bookings',
      select: { start: true, end: true },
      where: {
        and: expect.arrayContaining([
          { business: { equals: 985 } },
          { status: { in: ['pending', 'confirmed'] } },
        ]),
      },
    })
    expect(finds[1]).toMatchObject({ collection: 'closures' })
  })
})

describe('takenNightsOf with cleaning nights', () => {
  it('takes the nights before check-in and from check-out day', () => {
    expect(
      takenNightsOf([stay('2026-12-14', '2026-12-16')], [], '2026-12-10', '2026-12-31', 1),
    ).toEqual(['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16'])
    expect(
      takenNightsOf([stay('2026-12-14', '2026-12-15')], [], '2026-12-10', '2026-12-31', 2),
    ).toEqual(['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16'])
  })
})
