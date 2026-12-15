import { describe, expect, it } from 'vitest'
import { visitView } from './visit-public'

const TODAY = '2027-07-10'

describe('visitView', () => {
  it('shows nothing for kinds without visit details, or with nothing filled in', () => {
    expect(visitView({ subcategories: ['cafes'], visit: { lineup: 'x' } }, TODAY)).toBeNull()
    expect(visitView({ subcategories: ['festivals'], visit: {} }, TODAY)).toBeNull()
    expect(visitView({ subcategories: ['festivals'] }, TODAY)).toBeNull()
  })

  it('lists the festival editions not over yet, soonest first, and marks one on now', () => {
    const view = visitView(
      {
        subcategories: ['festivals'],
        visit: {
          festivalDates: [
            { startsOn: '2027-08-01', endsOn: '2027-08-05' },
            { startsOn: '2026-07-01', endsOn: '2026-07-05' },
            { startsOn: '2027-07-08', endsOn: '2027-07-12' },
          ],
        },
      },
      TODAY,
    )
    expect(view?.editions).toEqual([
      { startsOn: '2027-07-08', endsOn: '2027-07-12', now: true },
      { startsOn: '2027-08-01', endsOn: '2027-08-05', now: false },
    ])
    expect(view?.lastEditionOnly).toBe(false)
  })

  it('keeps only the latest edition, marked as the last, when every one is past', () => {
    const view = visitView(
      {
        subcategories: ['festivals'],
        visit: {
          festivalDates: [
            { startsOn: '2025-07-01', endsOn: '2025-07-05' },
            { startsOn: '2026-07-01', endsOn: '2026-07-05' },
          ],
        },
      },
      TODAY,
    )
    expect(view?.editions).toEqual([{ startsOn: '2026-07-01', endsOn: '2026-07-05', now: false }])
    expect(view?.lastEditionOnly).toBe(true)
  })

  it('groups tour departures by day in week order, times sorted', () => {
    const view = visitView(
      {
        subcategories: ['guided-tours'],
        visit: {
          departures: [
            { day: 'sat', time: '14:00' },
            { day: 'mon', time: '09:00' },
            { day: 'sat', time: '09:30' },
            { day: 'xyz', time: '10:00' },
          ],
          languages: ['fr', 'en', 'zz'],
          durationHours: 3,
          maxGroupSize: 12,
        },
      },
      TODAY,
    )
    expect(view?.departures).toEqual([
      { day: 'mon', times: ['09:00'] },
      { day: 'sat', times: ['09:30', '14:00'] },
    ])
    expect(view?.languages).toEqual(['en', 'fr'])
    expect(view?.durationHours).toBe(3)
    expect(view?.maxGroupSize).toBe(12)
  })

  it('hides details the kind of place does not state', () => {
    const view = visitView(
      {
        subcategories: ['pools'],
        visit: { seasonFrom: 6, seasonTo: 9, lineup: 'DJ', meetingPoint: 'Gate', minAge: 5 },
      },
      TODAY,
    )
    expect(view).toMatchObject({ season: { from: 6, to: 9 }, lineup: null, meetingPoint: null })
    expect(view?.minAge).toBeNull()
  })

  it('drops a ticket link that is not a web link', () => {
    const view = visitView(
      { subcategories: ['festivals'], visit: { ticketUrl: 'javascript:alert(1)', lineup: 'A' } },
      TODAY,
    )
    expect(view?.ticketUrl).toBeNull()
  })
})
