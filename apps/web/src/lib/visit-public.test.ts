import { describe, expect, it } from 'vitest'
import { serviceTimesOf, visitView } from './visit-public'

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
        visit: { seasonFrom: 6, seasonTo: 9, lineup: 'DJ', meetingPoint: 'Gate' },
      },
      TODAY,
    )
    expect(view).toMatchObject({ season: { from: 6, to: 9 }, lineup: null, meetingPoint: null })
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

  it('shows what a service does, and no regions or languages (counters such as Whish, OMT)', () => {
    const view = visitView(
      {
        subcategories: ['services'],
        visit: {
          serviceType: 'Money transfer and bill payment',
          areaServed: ['keserwan', 'beirut'],
          languages: ['ar', 'en'],
        },
      },
      TODAY,
    )
    expect(view).toMatchObject({
      serviceType: 'Money transfer and bill payment',
      areaServed: [],
      languages: [],
    })
  })
})

describe('visitView for activities (16 December 2026)', () => {
  it('shows the kinds in list order and the priced lines, hiding unknown values', () => {
    const view = visitView(
      {
        subcategories: ['activities'],
        visit: {
          activityTypes: ['snorkelling', 'scuba-diving', 'made-up'],
          activityOffers: [
            {
              name: 'Discovery dive',
              activityType: 'scuba-diving',
              durationHours: 3,
              minAge: 10,
              level: 'beginners',
              price: 80,
              childPrice: null,
            },
            { name: 'No price', price: null },
            { name: 'Snorkel', activityType: 'nope', level: 'pro', price: 35, childPrice: 20 },
          ],
          meetingPoint: 'not for activities',
          durationHours: 2,
        },
      },
      TODAY,
    )
    expect(view?.activityTypes).toEqual(['scuba-diving', 'snorkelling'])
    expect(view?.activityOffers).toEqual([
      {
        name: 'Discovery dive',
        activityType: 'scuba-diving',
        durationHours: 3,
        minAge: 10,
        level: 'beginners',
        price: 80,
        childPrice: null,
      },
      {
        name: 'Snorkel',
        activityType: null,
        durationHours: null,
        minAge: null,
        level: null,
        price: 35,
        childPrice: 20,
      },
    ])
    expect(view?.meetingPoint).toBeNull()
    expect(view?.durationHours).toBeNull()
  })

  it('says nothing for an activity with no kinds, lines or season', () => {
    expect(visitView({ subcategories: ['activities'], visit: {} }, TODAY)).toBeNull()
  })
})

describe('serviceTimesOf', () => {
  const visit = { kitchenClosesAt: '22:30', barClosesAt: 'late' }

  it('gives a restaurant and a nightlife venue their usable times', () => {
    for (const kind of ['restaurants', 'nightlife'])
      expect(serviceTimesOf({ subcategories: [kind], visit })).toEqual({
        kitchen: '22:30',
        bar: null,
      })
  })

  it('says nothing for other kinds, and adds no Visit details section', () => {
    expect(serviceTimesOf({ subcategories: ['cafes'], visit })).toEqual({
      kitchen: null,
      bar: null,
    })
    expect(serviceTimesOf({ subcategories: ['restaurants'] })).toEqual({ kitchen: null, bar: null })
    expect(visitView({ subcategories: ['restaurants'], visit }, TODAY)).toBeNull()
  })
})
