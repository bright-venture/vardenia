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
      { startsOn: '2027-07-08', endsOn: '2027-07-12', now: true, lineup: null, tickets: [] },
      { startsOn: '2027-08-01', endsOn: '2027-08-05', now: false, lineup: null, tickets: [] },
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
    expect(view?.editions).toEqual([
      { startsOn: '2026-07-01', endsOn: '2026-07-05', now: false, lineup: null, tickets: [] },
    ])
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

  it('gives an edition its own line-up and ticket types, cheapest first', () => {
    const view = visitView(
      {
        subcategories: ['festivals'],
        visit: {
          festivalDates: [
            {
              startsOn: '2027-08-01',
              endsOn: '2027-08-05',
              lineup: ' Band A ',
              tickets: [
                { name: 'VIP', price: 120 },
                { name: 'General admission', price: 40 },
                { name: '', price: 10 },
                { name: 'Free?', price: 0 },
              ],
            },
            { startsOn: '2027-09-01', endsOn: '2027-09-02', lineup: '' },
          ],
        },
      },
      TODAY,
    )
    expect(view?.editions.map((e) => [e.lineup, e.tickets])).toEqual([
      [
        'Band A',
        [
          { name: 'General admission', price: 40 },
          { name: 'VIP', price: 120 },
        ],
      ],
      [null, []],
    ])
  })

  it('lists weekly event nights in week order, then dated ones not past yet', () => {
    const view = visitView(
      {
        subcategories: ['nightlife'],
        visit: {
          eventNights: [
            { name: 'New Year', date: '2027-12-31' },
            { name: 'Old party', date: '2027-01-01' },
            { name: 'Latin night', day: 'fri', details: 'Salsa lesson at 21:00' },
            { name: 'Jazz', day: 'tue' },
            { name: '', day: 'sat' },
          ],
        },
      },
      TODAY,
    )
    expect(view?.eventNights.map((n) => n.name)).toEqual(['Jazz', 'Latin night', 'New Year'])
    expect(view?.eventNights[1]).toEqual({
      name: 'Latin night',
      day: 'fri',
      date: null,
      details: 'Salsa lesson at 21:00',
    })
  })

  it('shows the service, the regions served in map order and the languages', () => {
    const view = visitView(
      {
        subcategories: ['services'],
        visit: {
          serviceType: 'Wedding photography',
          areaServed: ['keserwan', 'beirut', 'atlantis'],
          languages: ['ar', 'en'],
        },
      },
      TODAY,
    )
    expect(view).toMatchObject({
      serviceType: 'Wedding photography',
      areaServed: ['beirut', 'keserwan'],
      languages: ['ar', 'en'],
    })
  })
})
