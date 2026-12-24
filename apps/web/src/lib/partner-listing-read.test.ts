import { describe, expect, it } from 'vitest'
import { EDITABLE_SELECT, toEditable } from './partner-listing-read'
import { buildListingPatch, textToDescription } from './partner-listing-edit'

const getaway = {
  id: 7,
  name: 'Cedar House',
  subcategories: ['getaways'],
  tagline: 'Quiet',
  description: textToDescription('One\nTwo', 'ltr'),
  contact: { phone: '03 123 456', email: null },
  stay: {
    nightlyPrice: 120,
    extraGuestFee: 0,
    childrenCountAsGuests: false,
    minNights: 1,
    packages: [{ id: 'abc', label: 'Weekend', price: 300, unit: 'per-stay', active: false }],
  },
  features: { pool: true },
  seatingAreas: [],
}

describe('toEditable', () => {
  it('reads kinds from the subcategories with the core rules', () => {
    expect(toEditable(getaway).kinds).toEqual({
      hotel: false,
      getaway: true,
      seating: false,
      canBook: true,
      amenities: expect.any(Array),
      guestPrices: expect.any(Array),
      freeEntry: expect.any(Boolean),
      visit: expect.any(Array),
      runsOnDates: expect.any(Boolean),
    })
    // A cafe can never book (15 December 2026): its form leaves out payments.
    expect(toEditable({ id: 3, subcategories: ['cafes'] }).kinds.canBook).toBe(false)
    expect(toEditable({ id: 1, subcategories: ['hotels'] }).kinds.hotel).toBe(true)
    const restaurant = toEditable({ id: 2, subcategories: ['restaurants'] })
    expect(restaurant.kinds.seating).toBe(true)
    expect(restaurant.restaurant).toBe(true)
  })

  it('reads the stored values so that saving them unchanged sends nothing', () => {
    const listing = toEditable(getaway)
    expect(listing.initial.stay.packages[0]).toMatchObject({ id: 'abc', active: false })
    expect(listing.initial.stay.childrenCountAsGuests).toBe(false)
    expect(listing.initial.description).toBe('One\nTwo')
    const { body } = buildListingPatch(listing.initial, listing.initial, listing.kinds, {
      descriptionEditable: listing.descriptionEditable,
      dir: 'ltr',
    })
    expect(body).toEqual({})
  })

  it('marks a formatted description as not editable', () => {
    const listing = toEditable({
      id: 3,
      description: { root: { type: 'root', children: [{ type: 'list', children: [] }] } },
    })
    expect(listing.descriptionEditable).toBe(false)
    expect(listing.initial.description).toBe('')
  })
})

/** Arabic words, spelled by code point so this source file stays ASCII. */
const HOLIDAY = String.fromCharCode(0x639, 0x637, 0x644, 0x629)
const OFFER = String.fromCharCode(0x628, 0x627, 0x642, 0x629)

describe('toEditable: required values from other languages (review C1)', () => {
  /** The same listing read with locale 'all': localized values per language. */
  const all = {
    id: 7,
    name: { en: 'Cedar House', ar: null },
    stay: {
      packages: [
        { id: 'abc', label: { en: 'Weekend', ar: null }, description: { en: 'Two nights' } },
        { id: 'def', label: { en: 'Holiday', ar: HOLIDAY } },
        { id: 'jkl', label: { en: null, ar: OFFER } },
      ],
    },
  }

  it('fills a blank package name from the default language, then any other, by row id', () => {
    const arabic = {
      id: 7,
      name: null,
      subcategories: ['getaways'],
      stay: {
        packages: [
          { id: 'abc', label: null, description: null, price: 300 },
          { id: 'def', label: HOLIDAY, price: 100 },
          { id: 'ghi', label: null, price: 50 },
        ],
      },
    }
    const rows = toEditable(arabic, all).initial.stay.packages
    expect(rows.map((row) => row.label)).toEqual(['Weekend', HOLIDAY, ''])
    expect(rows[0]!.description).toBe('')
  })

  it('scenario 3: on the English page a package named only in Arabic gets that name', () => {
    const english = {
      id: 7,
      name: 'Cedar House',
      subcategories: ['getaways'],
      stay: { packages: [{ id: 'jkl', label: null, price: 10 }] },
    }
    expect(toEditable(english, all).initial.stay.packages[0]!.label).toBe(OFFER)
  })

  it('scenario 1: the name to send is this language one, else the default one', () => {
    expect(toEditable({ id: 7, name: null }, all).requiredName).toBe('Cedar House')
    expect(toEditable({ id: 7, name: 'Local' }, all).requiredName).toBe('Local')
    expect(toEditable({ id: 7, name: null }, null).requiredName).toBe('')
  })

  it('reads amenities and payments (review I1)', () => {
    const listing = toEditable({
      id: 1,
      amenities: ['pool', 'wifi'],
      payments: { cash: true, card: null, omt: true },
    })
    expect(listing.initial.amenities).toEqual(['pool', 'wifi'])
    expect(listing.initial.payments).toEqual({ cash: true, card: false, whish: false, omt: true })
  })
})

describe('toEditable: restaurant hours and booking (Task 6)', () => {
  const restaurant = {
    id: 9,
    name: 'Em Sherif',
    subcategories: ['restaurants'],
    openingHours: [
      { id: 'h1', day: 'mon', opens: '12:00', closes: '15:00', closed: false },
      { id: 'h2', day: 'tue', closed: true },
    ],
    booking: { enabled: true, autoConfirm: true, capacity: 20, cancellationNoticeHours: 4 },
  }

  it('reads hours with their ids and the three booking settings', () => {
    const { initial } = toEditable(restaurant)
    expect(initial.openingHours).toEqual([
      { id: 'h1', day: 'mon', opens: '12:00', closes: '15:00', closed: false },
      { id: 'h2', day: 'tue', opens: '', closes: '', closed: true },
    ])
    // Unset means two hours; autoConfirm and capacity are not read at all.
    expect(initial.booking).toEqual({
      enabled: true,
      cancellationNoticeHours: 4,
      durationMode: '2h',
      lastBookingMinutes: 60,
      leadTimeMinutes: 0,
      minPartySize: 1,
      maxPartySize: 20,
      maxAdvanceDays: 365,
      checkInTime: '',
      checkOutTime: '',
      maxNights: '',
    })
  })

  it('saving the stored values unchanged sends nothing', () => {
    const listing = toEditable(restaurant)
    const { body } = buildListingPatch(listing.initial, listing.initial, listing.kinds, {
      descriptionEditable: listing.descriptionEditable,
      dir: 'ltr',
    })
    expect(body).toEqual({})
  })

  it('a listing with no booking group reads as off', () => {
    expect(toEditable({ id: 1, subcategories: ['restaurants'] }).initial.booking).toEqual({
      enabled: false,
      cancellationNoticeHours: null,
      durationMode: '2h',
      lastBookingMinutes: 60,
      leadTimeMinutes: 0,
      minPartySize: 1,
      maxPartySize: 20,
      maxAdvanceDays: 365,
      checkInTime: '',
      checkOutTime: '',
      maxNights: '',
    })
  })
})

describe('toEditable: the menu (Task 11)', () => {
  const restaurant = { id: 9, name: 'Em Sherif', subcategories: ['restaurants'] }

  it('reads a populated menu file as the form shows it', () => {
    const menu = {
      id: 41,
      url: '/media/menu-a.pdf',
      filename: 'menu-a.pdf',
      mimeType: 'application/pdf',
    }
    expect(toEditable({ ...restaurant, menu }).initial.menu).toEqual({
      id: 41,
      url: '/media/menu-a.pdf',
      name: 'menu-a.pdf',
      mimeType: 'application/pdf',
    })
  })

  it('keeps a bare id, so saving unchanged sends nothing', () => {
    const editable = toEditable({ ...restaurant, menu: 41 })
    expect(editable.initial.menu).toMatchObject({ id: 41 })
    const kinds = editable.kinds
    expect(
      buildListingPatch(editable.initial, editable.initial, kinds, {
        descriptionEditable: true,
        dir: 'ltr',
      }).body,
    ).toEqual({})
  })

  it('is null when there is none', () => {
    expect(toEditable(restaurant).initial.menu).toBeNull()
    expect(toEditable({ ...restaurant, menu: null }).initial.menu).toBeNull()
  })
})

describe('the query behind the form', () => {
  it('reads every field the form is filled from', () => {
    const kinds = ['nightlife', 'restaurants', 'hotels', 'guest-houses', 'festivals', 'pools']
    const used = new Set<string>()
    for (const kind of kinds) {
      const doc = new Proxy<Record<string, unknown>>(
        { id: 3, name: 'Place', subcategories: [kind] },
        {
          get: (target, key) => {
            if (typeof key === 'string') used.add(key)
            return Reflect.get(target, key)
          },
        },
      )
      toEditable(doc)
    }
    // The id always comes back, and the menu has its own query.
    const missing = [...used].filter(
      (key) => !['id', 'menu'].includes(key) && !(key in EDITABLE_SELECT),
    )
    expect(used.has('nightlife')).toBe(true)
    expect(missing).toEqual([])
  })
})
