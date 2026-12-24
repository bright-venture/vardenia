import { describe, expect, it } from 'vitest'
import { PARTNER_EDITABLE_BOOKING_KEYS, PARTNER_EDITABLE_FIELDS } from '@vardenia/core'
import { Businesses } from '../collections/Businesses'
import { checkAllowedBody } from './field-shape'
import {
  adoptRowIds,
  buildListingPatch,
  descriptionParagraphs,
  editsOpeningHours,
  descriptionText,
  emptyDraft,
  humanisePath,
  readSaveErrors,
  splitFieldErrors,
  textToDescription,
  toggleFacility,
  type ActivityOfferRow,
  type ListingDraft,
  type ListingKinds,
} from './partner-listing-edit'

const ALL: ListingKinds = { hotel: true, getaway: true, seating: true }
const NONE: ListingKinds = { hotel: false, getaway: false, seating: false }

const base = (): ListingDraft => ({
  ...emptyDraft(),
  tagline: 'By the sea',
  description: 'First line\nSecond line',
  address: 'Main street',
  mapUrl: 'https://www.google.com/maps/@33.89,35.50,17z',
  contact: { ...emptyDraft().contact, phone: '+961 1 234 567' },
  facilities: ['free-wifi', 'bar'],
  popularFacilities: ['bar'],
  propertyHighlights: ['pool'],
  stay: {
    nightlyPrice: '120',
    includedGuests: '4',
    maxGuests: '6',
    extraGuestFee: '15.5',
    childrenCountAsGuests: true,
    minNights: '2',
    weekendPrice: '',
    weekendNights: [5, 6],
    cleaningFee: '',
    cleaningNights: '0',
    seasons: [],
    packages: [
      {
        key: 'a',
        id: 'pkg-1',
        label: 'Weekend',
        description: '',
        price: '300',
        unit: 'per-stay',
        active: true,
        nights: '',
        arrivalDay: '',
        availableFrom: '',
        availableTo: '',
      },
    ],
  },
  features: { ...emptyDraft().features, pool: true },
  seatingAreas: [
    { key: 'b', id: 'area-1', setting: 'indoor', smoking: false, tables: '10', label: '' },
  ],
})

/** Every key of a body, at any depth, joined by dots (array indexes included). */
function paths(value: unknown, prefix = ''): string[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => paths(v, `${prefix}${i}.`))
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => [
      `${prefix}${k}`,
      ...paths(v, `${prefix}${k}.`),
    ])
  }
  return []
}

describe('buildListingPatch', () => {
  it('sends nothing when nothing changed', () => {
    expect(
      buildListingPatch(base(), base(), ALL, { descriptionEditable: true, dir: 'ltr' }),
    ).toEqual({
      body: {},
      problems: {},
    })
  })

  it('sends only the top-level fields that changed', () => {
    const draft = base()
    draft.tagline = 'On the sea'
    draft.contact.instagram = 'vardenia'
    const { body } = buildListingPatch(base(), draft, ALL, {
      descriptionEditable: true,
      dir: 'ltr',
    })
    // A getaway with packages also carries its stay group (C1, see below).
    expect(Object.keys(body).sort()).toEqual(['contact', 'stay', 'tagline'])
    expect(body.tagline).toBe('On the sea')
    expect(body.contact).toMatchObject({
      phone: '+961 1 234 567',
      instagram: 'vardenia',
      email: null,
    })
  })

  it('never sends a key outside PARTNER_EDITABLE_FIELDS, and the guard accepts every body', () => {
    const initial = emptyDraft()
    const draft = base()
    draft.stay.packages.push({
      key: 'new',
      id: null,
      label: 'Breakfast',
      description: 'With eggs',
      price: '20',
      unit: 'per-person-per-night',
      active: false,
      nights: '',
      arrivalDay: '',
      availableFrom: '',
      availableTo: '',
    })
    draft.seatingAreas.push({
      key: 'c',
      id: null,
      setting: 'outdoor',
      smoking: true,
      tables: '4',
      label: 'Terrace',
    })
    const { body, problems } = buildListingPatch(initial, draft, ALL, {
      descriptionEditable: true,
      dir: 'rtl',
    })
    expect(problems).toEqual({})
    for (const key of Object.keys(body)) {
      expect(PARTNER_EDITABLE_FIELDS as readonly string[]).toContain(key)
    }
    // The real guard, on the real collection: unknown keys at any depth are refused.
    expect(() => checkAllowedBody(body, Businesses.fields, PARTNER_EDITABLE_FIELDS)).not.toThrow()
    // The React row keys never travel.
    expect(paths(body).some((p) => p.endsWith('.key'))).toBe(false)
    expect(Object.keys(body)).not.toContain('location')
  })

  it('leaves out fields the listing kind may not have', () => {
    const { body } = buildListingPatch(emptyDraft(), base(), NONE, {
      descriptionEditable: true,
      dir: 'ltr',
    })
    expect(Object.keys(body).sort()).toEqual([
      'address',
      'contact',
      'description',
      'mapUrl',
      'tagline',
    ])
  })

  it('never sends a description it may not edit', () => {
    const draft = base()
    draft.description = 'changed'
    const { body } = buildListingPatch(base(), draft, NONE, {
      descriptionEditable: false,
      dir: 'ltr',
    })
    expect(body).toEqual({})
  })

  it('turns blanks into null and numbers into numbers, and keeps row ids', () => {
    const draft = base()
    draft.stay.maxGuests = ''
    draft.stay.extraGuestFee = '0'
    draft.address = '   '
    const { body } = buildListingPatch(base(), draft, ALL, {
      descriptionEditable: true,
      dir: 'ltr',
    })
    expect(body.address).toBeNull()
    expect(body.stay).toEqual({
      nightlyPrice: 120,
      includedGuests: 4,
      maxGuests: null,
      extraGuestFee: 0,
      childrenCountAsGuests: true,
      minNights: 2,
      weekendPrice: null,
      weekendNights: '5,6',
      cleaningFee: null,
      cleaningNights: 0,
      seasons: [],
      packages: [
        {
          id: 'pkg-1',
          label: 'Weekend',
          description: null,
          price: 300,
          unit: 'per-stay',
          active: true,
          nights: null,
          arrivalDay: null,
          availableFrom: null,
          availableTo: null,
        },
      ],
    })
  })

  it('reports a number it cannot read instead of sending it', () => {
    const draft = base()
    draft.stay.nightlyPrice = 'abc'
    draft.seatingAreas[0]!.tables = '1e'
    const { body, problems } = buildListingPatch(base(), draft, ALL, {
      descriptionEditable: true,
      dir: 'ltr',
    })
    expect(problems).toEqual({ 'stay.nightlyPrice': 'number', 'seatingAreas.0.tables': 'number' })
    expect(body).toEqual({})
  })

  it('sends a changed description as a plain Lexical document in the page direction', () => {
    const draft = base()
    draft.description = 'Hello\n\nWorld'
    const { body } = buildListingPatch(base(), draft, NONE, {
      descriptionEditable: true,
      dir: 'rtl',
    })
    const doc = body.description as { root: { direction: string; children: unknown[] } }
    expect(doc.root.direction).toBe('rtl')
    expect(descriptionParagraphs(doc)).toEqual(['Hello', 'World'])
  })

  it('clears the description with null', () => {
    const draft = base()
    draft.description = '  '
    const { body } = buildListingPatch(base(), draft, NONE, {
      descriptionEditable: true,
      dir: 'ltr',
    })
    expect(body.description).toBeNull()
  })

  it('compares facilities as a set, so reordering is not a change', () => {
    const draft = base()
    draft.facilities = ['bar', 'free-wifi']
    expect(
      buildListingPatch(base(), draft, ALL, { descriptionEditable: true, dir: 'ltr' }).body,
    ).toEqual({})
  })
})

describe('toggleFacility', () => {
  it('drops a facility from the popular list when it is unticked', () => {
    expect(
      toggleFacility({ facilities: ['bar', 'spa-wellness'], popularFacilities: ['bar'] }, 'bar'),
    ).toEqual({ facilities: ['spa-wellness'], popularFacilities: [] })
  })
  it('adds a facility', () => {
    expect(toggleFacility({ facilities: [], popularFacilities: [] }, 'bar')).toEqual({
      facilities: ['bar'],
      popularFacilities: [],
    })
  })
})

describe('descriptions', () => {
  it('reads plain paragraphs back as lines', () => {
    expect(descriptionText(textToDescription('One\nTwo', 'ltr'))).toBe('One\nTwo')
    expect(descriptionText(null)).toBe('')
  })

  it('refuses to flatten a description with formatting, headings, lists or links', () => {
    const bold = textToDescription('Bold', 'ltr') as unknown as {
      root: { children: { children: { format: number }[] }[] }
    }
    bold.root.children[0]!.children[0]!.format = 1
    expect(descriptionParagraphs(bold)).toBeNull()
    expect(
      descriptionParagraphs({
        root: { type: 'root', children: [{ type: 'heading', children: [] }] },
      }),
    ).toBeNull()
    expect(
      descriptionParagraphs({
        root: {
          type: 'root',
          children: [{ type: 'paragraph', children: [{ type: 'link', children: [] }] }],
        },
      }),
    ).toBeNull()
  })

  it('treats an empty or missing description as editable and empty', () => {
    expect(descriptionParagraphs(undefined)).toEqual([])
    expect(descriptionParagraphs({ root: { type: 'root', children: [] } })).toEqual([])
  })
})

describe('readSaveErrors', () => {
  it('puts Payload field errors beside their fields', () => {
    expect(
      readSaveErrors({
        errors: [
          {
            name: 'ValidationError',
            message: 'The following fields are invalid: contact.phone, stay.maxGuests',
            data: {
              errors: [
                { path: 'contact.phone', message: 'Use 6 to 20 characters.' },
                { path: 'stay.maxGuests', message: 'Too low.' },
              ],
            },
          },
        ],
      }),
    ).toEqual({
      fields: { 'contact.phone': 'Use 6 to 20 characters.', 'stay.maxGuests': 'Too low.' },
      message: 'The following fields are invalid: contact.phone, stay.maxGuests',
    })
  })

  it('keeps a guard refusal as the general message', () => {
    expect(
      readSaveErrors({ errors: [{ message: '"tier" cannot be changed from a partner account.' }] }),
    ).toEqual({ fields: {}, message: '"tier" cannot be changed from a partner account.' })
  })

  it('copes with a body that is not JSON', () => {
    expect(readSaveErrors(null)).toEqual({ fields: {}, message: null })
    expect(readSaveErrors('nope')).toEqual({ fields: {}, message: null })
  })
})

describe('adoptRowIds', () => {
  it('takes the ids Payload gave new rows, by position', () => {
    const draft = base()
    draft.seatingAreas.push({
      key: 'n',
      id: null,
      setting: 'outdoor',
      smoking: false,
      tables: '2',
      label: '',
    })
    const next = adoptRowIds(draft, {
      stay: { packages: [{ id: 'pkg-1' }] },
      seatingAreas: [{ id: 'area-1' }, { id: 'area-2' }],
    })
    expect(next.seatingAreas.map((row) => row.id)).toEqual(['area-1', 'area-2'])
    expect(next.stay.packages[0]!.id).toBe('pkg-1')
    expect(adoptRowIds(draft, null).seatingAreas[1]!.id).toBeNull()
  })
})

describe('descriptions with layout', () => {
  it('locks a description with alignment, indentation or inline style', () => {
    const para = (extra: object, text: object = {}) => ({
      root: {
        type: 'root',
        children: [
          { type: 'paragraph', ...extra, children: [{ type: 'text', text: 'x', ...text }] },
        ],
      },
    })
    expect(descriptionParagraphs(para({ format: 'center' }))).toBeNull()
    expect(descriptionParagraphs(para({ indent: 1 }))).toBeNull()
    expect(descriptionParagraphs(para({}, { style: 'color: red' }))).toBeNull()
    expect(descriptionParagraphs(para({ format: '', indent: 0 }, { style: '' }))).toEqual(['x'])
  })
})

describe('review fixes: required localized values (C1)', () => {
  const opts = { descriptionEditable: true, dir: 'rtl' as const }

  it('scenario 1: off the default language, the name is always sent with a change', () => {
    const draft = base()
    draft.tagline = 'changed'
    const { body } = buildListingPatch(base(), draft, NONE, { ...opts, requiredName: 'Cafe Nour' })
    expect(body).toEqual({ tagline: 'changed', name: 'Cafe Nour' })
    // Nothing changed: nothing sent, not even the name.
    expect(
      buildListingPatch(base(), base(), NONE, { ...opts, requiredName: 'Cafe Nour' }).body,
    ).toEqual({})
    // In the default language no name is added.
    expect(Object.keys(buildListingPatch(base(), draft, NONE, opts).body)).toEqual(['tagline'])
  })

  it('scenario 2 and 3: a getaway with packages always sends its stay group with a change', () => {
    const draft = base()
    draft.contact.phone = '03 999 999'
    const getawayOnly: ListingKinds = { hotel: false, getaway: true, seating: false }
    const { body } = buildListingPatch(base(), draft, getawayOnly, opts)
    expect(Object.keys(body).sort()).toEqual(['contact', 'stay'])
    expect((body.stay as { packages: { label: string }[] }).packages[0]!.label).toBe('Weekend')
    // Without packages the stay group is only sent when it changed.
    const bare = base()
    bare.stay.packages = []
    const changed = { ...bare, contact: { ...bare.contact, phone: '03 999 999' } }
    expect(Object.keys(buildListingPatch(bare, changed, getawayOnly, opts).body)).toEqual([
      'contact',
    ])
  })

  it('every body with the forced fields still holds only allow-listed keys the guard accepts', () => {
    const draft = base()
    draft.amenities = ['pool']
    draft.payments = { ...draft.payments, cash: true }
    const { body } = buildListingPatch(emptyDraft(), draft, ALL, { ...opts, requiredName: 'X' })
    for (const key of Object.keys(body)) {
      expect(PARTNER_EDITABLE_FIELDS as readonly string[]).toContain(key)
    }
    expect(() => checkAllowedBody(body, Businesses.fields, PARTNER_EDITABLE_FIELDS)).not.toThrow()
  })
})

describe('review fixes: amenities and payments (I1)', () => {
  const opts = { descriptionEditable: true, dir: 'ltr' as const }
  it('sends amenities as a set and payments as the whole group, for every kind', () => {
    const draft = base()
    draft.amenities = ['wifi', 'pool']
    draft.payments = { cash: true, card: false, whish: true, omt: false }
    const { body } = buildListingPatch(base(), draft, NONE, opts)
    expect(body).toEqual({
      amenities: ['wifi', 'pool'],
      payments: { cash: true, card: false, whish: true, omt: false },
    })
    const reordered = { ...draft, amenities: ['pool', 'wifi'] }
    expect(buildListingPatch(draft, reordered, NONE, opts).body).toEqual({})
  })
})

describe('review fixes: errors with no field on the form (C1c)', () => {
  it('splits errors into those beside a field and those the notice must carry', () => {
    const { placed, unplaced } = splitFieldErrors(
      {
        name: 'This field is required.',
        'contact.phone': 'Bad phone.',
        'stay.packages.0.label': 'This field is required.',
        heroImage: 'This field is required.',
        'seatingAreas.1.tables': 'Too few.',
      },
      { hotel: false, getaway: true, seating: false },
      true,
    )
    expect(placed).toEqual({
      'contact.phone': 'Bad phone.',
      'stay.packages.0.label': 'This field is required.',
    })
    expect(unplaced).toEqual([
      { path: 'name', label: 'Name', message: 'This field is required.' },
      { path: 'heroImage', label: 'Hero image', message: 'This field is required.' },
      { path: 'seatingAreas.1.tables', label: 'Seating areas 2 > tables', message: 'Too few.' },
    ])
  })

  it('does not place a description error when the description is locked', () => {
    expect(splitFieldErrors({ description: 'x' }, NONE, false).unplaced).toHaveLength(1)
    expect(splitFieldErrors({ description: 'x' }, NONE, true).placed).toEqual({ description: 'x' })
  })

  it('humanises paths', () => {
    expect(humanisePath('stay.packages.0.label')).toBe('Stay > packages 1 > label')
    expect(humanisePath('subcategories')).toBe('Subcategories')
  })
})

describe('review fixes: numbers typed by hand (M1)', () => {
  it('reports a typo in an optional number instead of clearing it', () => {
    const draft = base()
    draft.stay.maxGuests = '6o'
    const { body, problems } = buildListingPatch(base(), draft, ALL, {
      descriptionEditable: true,
      dir: 'ltr',
    })
    expect(problems).toEqual({ 'stay.maxGuests': 'number' })
    expect(body).toEqual({})
  })
})

describe('restaurant booking: opening hours and booking settings (Task 6)', () => {
  const RESTAURANT: ListingKinds = { hotel: false, getaway: false, seating: true }
  const options = { descriptionEditable: true, dir: 'ltr' as const }

  it('sends nothing when nothing changed', () => {
    expect(buildListingPatch(emptyDraft(), emptyDraft(), RESTAURANT, options).body).toEqual({})
  })

  it('sends the hours whole, keeping row ids, and no React keys', () => {
    const draft = emptyDraft()
    draft.openingHours = [
      { id: 'h1', day: 'mon', opens: '12:00', closes: '15:00', closed: false },
      { day: 'mon', opens: ' 19:00 ', closes: '23:00', closed: false },
    ]
    const { body } = buildListingPatch(emptyDraft(), draft, RESTAURANT, options)
    expect(body.openingHours).toEqual([
      { id: 'h1', day: 'mon', opens: '12:00', closes: '15:00', closed: false },
      { day: 'mon', opens: '19:00', closes: '23:00', closed: false },
    ])
  })

  it('sends exactly the owner booking keys, never enabled (the admin switch)', () => {
    const draft = emptyDraft()
    draft.booking = {
      maxNights: '',
      checkInTime: '',
      checkOutTime: '',
      enabled: true,
      minPartySize: 1,
      maxPartySize: 20,
      maxAdvanceDays: 365,
      cancellationNoticeHours: 12,
      durationMode: 'open',
      lastBookingMinutes: 60,
      leadTimeMinutes: 60,
    }
    const { body } = buildListingPatch(emptyDraft(), draft, RESTAURANT, options)
    expect(body.booking).toEqual({
      cancellationNoticeHours: 12,
      durationMode: 'open',
      lastBookingMinutes: '60',
      leadTimeMinutes: 60,
      minPartySize: 1,
      maxPartySize: 20,
      maxAdvanceDays: 365,
    })
    expect(Object.keys(body.booking as object).sort()).toEqual([
      'cancellationNoticeHours',
      'durationMode',
      'lastBookingMinutes',
      'leadTimeMinutes',
      'maxAdvanceDays',
      'maxPartySize',
      'minPartySize',
    ])
    expect(Object.keys(body)).toEqual(['booking'])
  })

  it('a restaurant sends nothing when only enabled differs', () => {
    const draft = emptyDraft()
    draft.booking = { ...draft.booking, enabled: true }
    expect(buildListingPatch(emptyDraft(), draft, RESTAURANT, options).body).toEqual({})
  })

  it('an empty notice is sent as null', () => {
    const initial = emptyDraft()
    initial.booking = {
      maxNights: '',
      checkInTime: '',
      checkOutTime: '',
      enabled: true,
      minPartySize: 1,
      maxPartySize: 20,
      maxAdvanceDays: 365,
      cancellationNoticeHours: 6,
      durationMode: '2h',
      lastBookingMinutes: 60,
      leadTimeMinutes: 60,
    }
    const draft = { ...initial, booking: { ...initial.booking, cancellationNoticeHours: null } }
    expect(buildListingPatch(initial, draft, RESTAURANT, options).body.booking).toMatchObject({
      cancellationNoticeHours: null,
    })
  })

  it.each([-1, 73, 1.5])('refuses a notice of %s hours locally', (hours) => {
    const draft = emptyDraft()
    draft.booking = {
      maxNights: '',
      checkInTime: '',
      checkOutTime: '',
      enabled: true,
      minPartySize: 1,
      maxPartySize: 20,
      maxAdvanceDays: 365,
      cancellationNoticeHours: hours,
      durationMode: '2h',
      lastBookingMinutes: 60,
      leadTimeMinutes: 60,
    }
    const { body, problems } = buildListingPatch(emptyDraft(), draft, RESTAURANT, options)
    expect(body).toEqual({})
    expect(problems).toEqual({ 'booking.cancellationNoticeHours': 'number' })
  })

  /*
   * Flipped in Task 12b: hotels and guest houses now send their cancellation
   * notice - and only that key, as the guard refuses `enabled` and
   * `durationMode` from them. Hours, the menu and the other booking keys stay
   * with restaurants, and any other kind still sends nothing.
   */
  it('hotels and guest houses send only the notice; never hours, enabled or duration', () => {
    const draft = emptyDraft()
    draft.openingHours = [{ day: 'mon', opens: '09:00', closes: '17:00', closed: false }]
    draft.booking = {
      maxNights: '',
      checkInTime: '',
      checkOutTime: '',
      enabled: true,
      minPartySize: 1,
      maxPartySize: 20,
      maxAdvanceDays: 365,
      cancellationNoticeHours: 1,
      durationMode: 'open',
      lastBookingMinutes: 60,
      leadTimeMinutes: 60,
    }
    for (const kinds of [
      { hotel: true, getaway: false, seating: false },
      { hotel: false, getaway: true, seating: false },
    ]) {
      expect(buildListingPatch(emptyDraft(), draft, kinds, options).body).toEqual({
        booking: {
          checkInTime: null,
          checkOutTime: null,
          cancellationNoticeHours: 1,
          leadTimeMinutes: 60,
          maxAdvanceDays: 365,
          // A guest house's longest stay (10 December 2026); empty is null.
          ...(kinds.getaway ? { maxDurationMinutes: null } : {}),
        },
      })
    }
    // A place that is neither a stay nor a restaurant (a cafe, a gym) sends its
    // hours, and nothing about booking (15 December 2026).
    expect(buildListingPatch(emptyDraft(), draft, NONE, options).body).toEqual({
      openingHours: [{ day: 'mon', opens: '09:00', closes: '17:00', closed: false }],
    })
  })

  it('a hotel sends nothing when only enabled or duration differ', () => {
    const draft = emptyDraft()
    draft.booking = { ...draft.booking, enabled: true, durationMode: 'open', leadTimeMinutes: 60 }
    const HOTEL: ListingKinds = { hotel: true, getaway: false, seating: false }
    expect(buildListingPatch(emptyDraft(), draft, HOTEL, options).body).toEqual({})
  })

  it.each([-1, 73, 1.5])('refuses a hotel notice of %s hours locally', (hours) => {
    const draft = emptyDraft()
    draft.booking = { ...draft.booking, cancellationNoticeHours: hours }
    const HOTEL: ListingKinds = { hotel: true, getaway: false, seating: false }
    const { body, problems } = buildListingPatch(emptyDraft(), draft, HOTEL, options)
    expect(body).toEqual({})
    expect(problems).toEqual({ 'booking.cancellationNoticeHours': 'number' })
  })

  it('a hotel+restaurant sends the restaurant keys, as a restaurant', () => {
    const draft = emptyDraft()
    draft.booking = {
      maxNights: '',
      checkInTime: '',
      checkOutTime: '',
      enabled: true,
      minPartySize: 1,
      maxPartySize: 20,
      maxAdvanceDays: 365,
      cancellationNoticeHours: 4,
      durationMode: 'open',
      lastBookingMinutes: 60,
      leadTimeMinutes: 60,
    }
    const both: ListingKinds = { hotel: true, getaway: false, seating: true }
    expect(buildListingPatch(emptyDraft(), draft, both, options).body.booking).toEqual({
      cancellationNoticeHours: 4,
      durationMode: 'open',
      lastBookingMinutes: '60',
      leadTimeMinutes: 60,
      minPartySize: 1,
      maxPartySize: 20,
      maxAdvanceDays: 365,
    })
  })

  it('places the notice error beside its field at a hotel, not hours or duration', () => {
    const HOTEL: ListingKinds = { hotel: true, getaway: false, seating: false }
    const fields = {
      'booking.cancellationNoticeHours': 'Whole hours',
      'booking.durationMode': 'x',
      'openingHours.0.opens': 'Use 24-hour time',
      menu: 'x',
    }
    expect(
      splitFieldErrors(fields, HOTEL, true)
        .unplaced.map((u) => u.path)
        .sort(),
    ).toEqual(['booking.durationMode', 'menu', 'openingHours.0.opens'].sort())
  })

  it('the guard shape check accepts a hotel body', () => {
    const draft = emptyDraft()
    draft.booking = { ...draft.booking, cancellationNoticeHours: 24 }
    const HOTEL: ListingKinds = { hotel: true, getaway: false, seating: false }
    const { body } = buildListingPatch(emptyDraft(), draft, HOTEL, options)
    expect(() =>
      checkAllowedBody(body, Businesses.fields, PARTNER_EDITABLE_FIELDS, {
        booking: PARTNER_EDITABLE_BOOKING_KEYS,
      }),
    ).not.toThrow()
  })

  it('the guard accepts the body for the real collection', () => {
    const draft = emptyDraft()
    draft.openingHours = [{ day: 'sun', opens: '10:00', closes: '02:00', closed: false }]
    draft.booking = {
      maxNights: '',
      checkInTime: '',
      checkOutTime: '',
      enabled: true,
      minPartySize: 1,
      maxPartySize: 20,
      maxAdvanceDays: 365,
      cancellationNoticeHours: 0,
      durationMode: '2h',
      lastBookingMinutes: 60,
      leadTimeMinutes: 60,
    }
    const { body } = buildListingPatch(emptyDraft(), draft, RESTAURANT, options)
    expect(() =>
      checkAllowedBody(body, Businesses.fields, PARTNER_EDITABLE_FIELDS, {
        booking: PARTNER_EDITABLE_BOOKING_KEYS,
      }),
    ).not.toThrow()
  })
})

describe('restaurant menu upload (Task 11)', () => {
  const RESTAURANT: ListingKinds = { hotel: false, getaway: false, seating: true }
  const options = { descriptionEditable: true, dir: 'ltr' as const }
  const pdf = { id: 41, url: '/media/menu-a.pdf', name: 'menu.pdf', mimeType: 'application/pdf' }

  it('starts with no menu and sends nothing when it did not change', () => {
    expect(emptyDraft().menu).toBeNull()
    const draft = { ...emptyDraft(), menu: pdf }
    expect(buildListingPatch(draft, { ...draft }, RESTAURANT, options).body).toEqual({})
  })

  it('submits the menu as a media id: attach, replace, remove', () => {
    const none = emptyDraft()
    const photo = { id: 42, url: '/media/menu-b.webp', name: 'menu.webp', mimeType: 'image/webp' }
    expect(buildListingPatch(none, { ...none, menu: pdf }, RESTAURANT, options).body).toEqual({
      menu: 41,
    })
    expect(
      buildListingPatch({ ...none, menu: pdf }, { ...none, menu: photo }, RESTAURANT, options).body,
    ).toEqual({ menu: 42 })
    expect(buildListingPatch({ ...none, menu: pdf }, none, RESTAURANT, options).body).toEqual({
      menu: null,
    })
  })

  it('passes the same guard check as the server runs, naming only an allowed field', () => {
    const none = emptyDraft()
    const { body } = buildListingPatch(none, { ...none, menu: pdf }, RESTAURANT, options)
    expect(() =>
      checkAllowedBody(body, Businesses.fields, PARTNER_EDITABLE_FIELDS, {
        booking: PARTNER_EDITABLE_BOOKING_KEYS,
      }),
    ).not.toThrow()
  })

  it('hotels and guest houses never send a menu from this form', () => {
    const none = emptyDraft()
    for (const kinds of [
      NONE,
      { hotel: true, getaway: false, seating: false },
      { hotel: false, getaway: true, seating: false },
    ]) {
      expect(buildListingPatch(none, { ...none, menu: pdf }, kinds, options).body).toEqual({})
    }
  })

  it('shows a menu error beside the control on a restaurant only', () => {
    const fields = { menu: 'Not allowed' }
    expect(splitFieldErrors(fields, RESTAURANT, true).placed).toEqual(fields)
    expect(splitFieldErrors(fields, NONE, true).unplaced).toHaveLength(1)
  })
})

describe('group sizes, days ahead and price range (9 December 2026)', () => {
  const RESTAURANT: ListingKinds = { hotel: false, getaway: false, seating: true }
  const options = { descriptionEditable: true, dir: 'ltr' as const }

  it('reports group sizes out of range or the wrong way round, and sends nothing', () => {
    for (const [min, max] of [
      [0, 8],
      [2, 101],
      [9, 4],
      [null, 8],
    ] as const) {
      const draft = emptyDraft()
      draft.booking = { ...draft.booking, minPartySize: min, maxPartySize: max }
      const { body, problems } = buildListingPatch(emptyDraft(), draft, RESTAURANT, options)
      expect(
        Object.keys(problems).some((p) => p.includes('PartySize')),
        `${min}-${max}`,
      ).toBe(true)
      expect(body).toEqual({})
    }
  })

  it('reports days ahead out of range', () => {
    for (const days of [0, 731, 2.5, null]) {
      const draft = emptyDraft()
      draft.booking = { ...draft.booking, maxAdvanceDays: days }
      expect(buildListingPatch(emptyDraft(), draft, RESTAURANT, options).problems).toHaveProperty(
        'booking.maxAdvanceDays',
      )
    }
  })

  it('never sends a price range: partners no longer set it (15 December 2026)', () => {
    expect(emptyDraft()).not.toHaveProperty('priceRange')
    expect(PARTNER_EDITABLE_FIELDS).not.toContain('priceRange')
  })
})

describe('check-in and check-out (10 December 2026)', () => {
  const RESTAURANT: ListingKinds = { hotel: false, getaway: false, seating: true }
  const options = { descriptionEditable: true, dir: 'ltr' as const }
  const kinds = { hotel: false, getaway: true, seating: false }
  const withTimes = (checkInTime: string, checkOutTime: string) => {
    const draft = emptyDraft()
    draft.booking = { ...draft.booking, checkInTime, checkOutTime }
    return buildListingPatch(emptyDraft(), draft, kinds, options)
  }

  it('sends the times a guest house owner typed', () => {
    const { body, problems } = withTimes('14:00', '10:30')
    expect(problems).toEqual({})
    expect(body.booking).toMatchObject({ checkInTime: '14:00', checkOutTime: '10:30' })
  })

  it('sends empty as null, for the 15:00 and 11:00 defaults', () => {
    expect(withTimes('', '').body).toEqual({})
    const draft = emptyDraft()
    draft.booking = { ...draft.booking, checkInTime: '14:00' }
    const initial = { ...draft, booking: { ...draft.booking } }
    initial.booking.checkInTime = '14:00'
    draft.booking.checkInTime = ''
    expect(buildListingPatch(initial, draft, kinds, options).body.booking).toMatchObject({
      checkInTime: null,
    })
  })

  it('flags a bad time and a check-out later than check-in', () => {
    expect(withTimes('3pm', '').problems).toEqual({ 'booking.checkInTime': 'time' })
    expect(withTimes('10:00', '12:00').problems).toEqual({ 'booking.checkOutTime': 'order' })
    expect(withTimes('', '16:00').problems).toEqual({ 'booking.checkOutTime': 'order' })
  })

  it('never sends them for a restaurant', () => {
    const draft = emptyDraft()
    draft.booking = { ...draft.booking, checkInTime: '14:00' }
    expect(buildListingPatch(emptyDraft(), draft, RESTAURANT, options).body).toEqual({})
  })
})

// 10 December 2026: weekend price, cleaning fee and nights, seasons.
describe('weekend, season and cleaning fields', () => {
  it('sends them as numbers and season rows', () => {
    const draft = base()
    draft.stay.weekendPrice = '160'
    draft.stay.cleaningFee = '40'
    draft.stay.cleaningNights = '1'
    draft.stay.seasons = [
      {
        key: 's',
        id: null,
        label: ' Ski season ',
        startsOn: '2027-01-01',
        endsOn: '2027-03-15',
        nightlyPrice: '250',
        weekendPrice: '',
      },
    ]
    const { body, problems } = buildListingPatch(base(), draft, ALL, {
      descriptionEditable: true,
      dir: 'ltr',
    })
    expect(problems).toEqual({})
    expect(body.stay).toMatchObject({
      weekendPrice: 160,
      cleaningFee: 40,
      cleaningNights: 1,
      seasons: [
        {
          label: 'Ski season',
          startsOn: '2027-01-01',
          endsOn: '2027-03-15',
          nightlyPrice: 250,
          weekendPrice: null,
        },
      ],
    })
  })

  it('reports a season price it cannot read', () => {
    const draft = base()
    draft.stay.seasons = [
      {
        key: 's',
        id: null,
        label: '',
        startsOn: '2027-01-01',
        endsOn: '2027-01-02',
        nightlyPrice: 'x',
        weekendPrice: '',
      },
    ]
    const { problems } = buildListingPatch(base(), draft, ALL, {
      descriptionEditable: true,
      dir: 'ltr',
    })
    expect(problems).toEqual({ 'stay.seasons.0.nightlyPrice': 'number' })
  })

  it('saves the weekend nights the owner ticked (14 December 2026)', () => {
    const draft = base()
    draft.stay.weekendNights = [0, 5, 6]
    const { body, problems } = buildListingPatch(base(), draft, ALL, {
      descriptionEditable: true,
      dir: 'ltr',
    })
    expect(problems).toEqual({})
    expect(body.stay).toMatchObject({ weekendNights: '0,5,6' })
  })

  it('keeps the ids Payload gives new season rows', () => {
    const draft = base()
    draft.stay.seasons = [
      {
        key: 's',
        id: null,
        label: '',
        startsOn: '2027-01-01',
        endsOn: '2027-01-02',
        nightlyPrice: '1',
        weekendPrice: '',
      },
    ]
    expect(
      adoptRowIds(draft, { stay: { seasons: [{ id: 'season-1' }] } }).stay.seasons[0]!.id,
    ).toBe('season-1')
  })
})

describe('longest stay (10 December 2026)', () => {
  const GETAWAY: ListingKinds = { hotel: false, getaway: true, seating: false }
  const options = { descriptionEditable: true, dir: 'ltr' as const }

  it('sends whole nights as minutes', () => {
    const draft = emptyDraft()
    draft.booking = { ...draft.booking, maxNights: '14' }
    const { body, problems } = buildListingPatch(emptyDraft(), draft, GETAWAY, options)
    expect(problems).toEqual({})
    expect((body.booking as { maxDurationMinutes: number }).maxDurationMinutes).toBe(1440 * 14)
  })

  it('refuses a longest stay below the minimum nights or out of range', () => {
    for (const maxNights of ['1', '0', '400', '2.5', 'abc']) {
      const draft = emptyDraft()
      draft.stay = { ...draft.stay, minNights: '2' }
      draft.booking = { ...draft.booking, maxNights }
      expect(buildListingPatch(emptyDraft(), draft, GETAWAY, options).problems, maxNights).toEqual(
        expect.objectContaining({ 'booking.maxNights': 'number' }),
      )
    }
  })
})

// Opening hours for every place that is not a stay (15 December 2026).
describe('editsOpeningHours', () => {
  const kind = (k: Partial<ListingKinds>): ListingKinds => ({
    hotel: false,
    getaway: false,
    seating: false,
    ...k,
  })
  it('lets restaurants and places that are not stays edit their hours', () => {
    expect(editsOpeningHours(kind({ seating: true }))).toBe(true)
    expect(editsOpeningHours(kind({}))).toBe(true)
    expect(editsOpeningHours(kind({ hotel: true, seating: true }))).toBe(true)
  })
  it('leaves hotel and guest house hours to the team', () => {
    expect(editsOpeningHours(kind({ hotel: true }))).toBe(false)
    expect(editsOpeningHours(kind({ getaway: true }))).toBe(false)
  })
})

describe('visit details (15 December 2026)', () => {
  const OPTS = { descriptionEditable: true, dir: 'ltr' as const }
  const festival: ListingKinds = {
    ...NONE,
    visit: ['festivalDates', 'lineup', 'ticketUrl'],
    runsOnDates: true,
  }
  const tour: ListingKinds = {
    ...NONE,
    visit: ['meetingPoint', 'departures', 'durationHours', 'languages', 'maxGroupSize', 'included'],
  }

  it('sends festival dates, line-up and ticket link, and no weekly hours', () => {
    const draft = emptyDraft()
    draft.visit.festivalDates = [
      {
        key: 'e',
        id: null,
        startsOn: '2027-07-08',
        endsOn: '2027-07-12',
        lineup: '',
        tickets: [],
      },
    ]
    draft.visit.ticketUrl = 'https://tickets.example/byblos'
    draft.openingHours = [{ day: 'mon', opens: '09:00', closes: '17:00' }] as never
    const { body, problems } = buildListingPatch(emptyDraft(), draft, festival, OPTS)
    expect(problems).toEqual({})
    expect(body.openingHours).toBeUndefined()
    expect(body.visit).toEqual({
      festivalDates: [{ startsOn: '2027-07-08', endsOn: '2027-07-12', lineup: null, tickets: [] }],
      lineup: null,
      ticketUrl: 'https://tickets.example/byblos',
    })
    expect(() => checkAllowedBody(body, Businesses.fields, PARTNER_EDITABLE_FIELDS)).not.toThrow()
    expect(editsOpeningHours(festival)).toBe(false)
  })

  it('refuses an edition that ends before it starts and a link that is not a web link', () => {
    const draft = emptyDraft()
    draft.visit.festivalDates = [
      {
        key: 'e',
        id: null,
        startsOn: '2027-07-12',
        endsOn: '2027-07-08',
        lineup: '',
        tickets: [],
      },
    ]
    draft.visit.ticketUrl = 'tickets.example'
    const { body, problems } = buildListingPatch(emptyDraft(), draft, festival, OPTS)
    expect(body).toEqual({})
    expect(problems).toEqual({
      'visit.festivalDates.0.endsOn': 'date',
      'visit.ticketUrl': 'url',
    })
  })

  it('sends only the fields a tour states, with numbers read and checked', () => {
    const draft = emptyDraft()
    draft.visit.meetingPoint = 'Byblos citadel gate'
    draft.visit.departures = [{ key: 'd', id: 'dep-1', day: 'sat', time: '09:30' }]
    draft.visit.durationHours = '3.5'
    draft.visit.maxGroupSize = '12'
    draft.visit.languages = ['en', 'fr']
    draft.visit.seasonFrom = '6'
    const { body, problems } = buildListingPatch(emptyDraft(), draft, tour, OPTS)
    expect(problems).toEqual({})
    expect(body.visit).toEqual({
      meetingPoint: 'Byblos citadel gate',
      departures: [{ id: 'dep-1', day: 'sat', time: '09:30' }],
      durationHours: 3.5,
      maxGroupSize: 12,
      languages: ['en', 'fr'],
      included: null,
    })
    expect(() => checkAllowedBody(body, Businesses.fields, PARTNER_EDITABLE_FIELDS)).not.toThrow()

    draft.visit.maxGroupSize = '0'
    draft.visit.departures[0]!.time = ''
    expect(buildListingPatch(emptyDraft(), draft, tour, OPTS).problems).toEqual({
      'visit.maxGroupSize': 'number',
      'visit.departures.0.time': 'time',
    })
  })

  it('sends the season months for pools and nothing for kinds without visit details', () => {
    const draft = emptyDraft()
    draft.visit.seasonFrom = '6'
    draft.visit.seasonTo = '9'
    const pool = buildListingPatch(emptyDraft(), draft, { ...NONE, visit: ['season'] }, OPTS)
    expect(pool.body.visit).toEqual({ seasonFrom: 6, seasonTo: 9 })
    expect(buildListingPatch(emptyDraft(), draft, NONE, OPTS).body.visit).toBeUndefined()
  })

  it('places visit errors beside their inputs only for kinds that show them', () => {
    const errors = { 'visit.ticketUrl': 'Bad', 'visit.departures.0.time': 'Bad' }
    expect(Object.keys(splitFieldErrors(errors, festival, true).placed)).toEqual([
      'visit.ticketUrl',
    ])
    expect(Object.keys(splitFieldErrors(errors, tour, true).placed)).toEqual([
      'visit.departures.0.time',
    ])
  })
})

describe('event nights, services and festival editions (15 December 2026)', () => {
  const OPTS = { descriptionEditable: true, dir: 'ltr' as const }
  const nightlife: ListingKinds = { ...NONE, visit: ['eventNights'] }
  const services: ListingKinds = { ...NONE, visit: ['serviceType'] }

  it('sends weekly and dated event nights, and refuses one with no name or no day and date', () => {
    const draft = emptyDraft()
    draft.visit.eventNights = [
      { key: 'a', id: 'n-1', name: 'Latin night', day: 'fri', date: '', details: 'Salsa' },
      { key: 'b', id: null, name: 'New Year', day: '', date: '2027-12-31', details: '' },
    ]
    const { body, problems } = buildListingPatch(emptyDraft(), draft, nightlife, OPTS)
    expect(problems).toEqual({})
    expect(body.visit).toEqual({
      eventNights: [
        {
          id: 'n-1',
          name: 'Latin night',
          day: 'fri',
          date: null,
          details: 'Salsa',
          type: null,
          startTime: null,
          closed: false,
        },
        {
          name: 'New Year',
          day: null,
          date: '2027-12-31',
          details: null,
          type: null,
          startTime: null,
          closed: false,
        },
      ],
    })
    expect(() => checkAllowedBody(body, Businesses.fields, PARTNER_EDITABLE_FIELDS)).not.toThrow()

    draft.visit.eventNights = [{ key: 'c', id: null, name: ' ', day: '', date: '', details: '' }]
    expect(buildListingPatch(emptyDraft(), draft, nightlife, OPTS).problems).toEqual({
      'visit.eventNights.0.name': 'required',
      'visit.eventNights.0.date': 'date',
    })
  })

  it('sends only what a service does', () => {
    const draft = emptyDraft()
    draft.visit.serviceType = ' Money transfer and bill payment '
    draft.visit.areaServed = ['beirut', 'keserwan']
    draft.visit.languages = ['ar', 'en']
    draft.visit.meetingPoint = 'not for services'
    const { body } = buildListingPatch(emptyDraft(), draft, services, OPTS)
    expect(body.visit).toEqual({ serviceType: 'Money transfer and bill payment' })
    expect(() => checkAllowedBody(body, Businesses.fields, PARTNER_EDITABLE_FIELDS)).not.toThrow()
  })

  it('gives a festival edition its own line-up and kinds of ticket', () => {
    const festival: ListingKinds = { ...NONE, visit: ['festivalDates'], runsOnDates: true }
    const draft = emptyDraft()
    draft.visit.festivalDates = [
      {
        key: 'e',
        id: 'ed-1',
        startsOn: '2027-07-08',
        endsOn: '2027-07-12',
        lineup: 'Band A',
        tickets: [
          { key: 't1', id: 'tk-1', name: 'General admission', price: '40' },
          { key: 't2', id: null, name: ' VIP ', price: '120.5' },
          { key: 't3', id: null, name: '', price: '' },
        ],
      },
    ]
    const { body, problems } = buildListingPatch(emptyDraft(), draft, festival, OPTS)
    expect(problems).toEqual({})
    expect(body.visit).toEqual({
      festivalDates: [
        {
          id: 'ed-1',
          startsOn: '2027-07-08',
          endsOn: '2027-07-12',
          lineup: 'Band A',
          tickets: [
            { id: 'tk-1', name: 'General admission', price: 40 },
            { name: 'VIP', price: 120.5 },
          ],
        },
      ],
    })
    expect(() => checkAllowedBody(body, Businesses.fields, PARTNER_EDITABLE_FIELDS)).not.toThrow()

    draft.visit.festivalDates[0]!.tickets = [
      { key: 'a', id: null, name: 'VIP', price: '' },
      { key: 'b', id: null, name: '', price: '30' },
      { key: 'c', id: null, name: 'Child', price: '0' },
    ]
    expect(buildListingPatch(emptyDraft(), draft, festival, OPTS).problems).toEqual({
      'visit.festivalDates.0.tickets.0.price': 'number',
      'visit.festivalDates.0.tickets.1.name': 'required',
      'visit.festivalDates.0.tickets.2.price': 'number',
    })
  })

  it('places ticket errors beside their inputs', () => {
    const festival: ListingKinds = { ...NONE, visit: ['festivalDates'], runsOnDates: true }
    const errors = { 'visit.festivalDates.0.tickets.1.price': 'Bad' }
    expect(Object.keys(splitFieldErrors(errors, festival, true).placed)).toEqual([
      'visit.festivalDates.0.tickets.1.price',
    ])
  })
})

describe('activities: kinds and price list (16 December 2026)', () => {
  const OPTS = { descriptionEditable: true, dir: 'ltr' as const }
  const activities: ListingKinds = {
    ...NONE,
    visit: ['activityTypes', 'activityOffers', 'season'],
  }
  const line = (change: Partial<ActivityOfferRow>): ActivityOfferRow => ({
    key: 'k',
    id: null,
    name: '',
    activityType: '',
    durationHours: '',
    minAge: '',
    level: '',
    price: '',
    childPrice: '',
    ...change,
  })

  it('sends the kinds and the filled lines, dropping blank ones', () => {
    const draft = emptyDraft()
    draft.visit.activityTypes = ['scuba-diving', 'snorkelling']
    draft.visit.activityOffers = [
      line({
        id: 'o-1',
        name: ' Discovery dive ',
        activityType: 'scuba-diving',
        durationHours: '3',
        minAge: '10',
        level: 'beginners',
        price: '80',
      }),
      line({ key: 'blank' }),
      line({ name: 'Boat trip', price: '35', childPrice: '20' }),
    ]
    const { body, problems } = buildListingPatch(emptyDraft(), draft, activities, OPTS)
    expect(problems).toEqual({})
    expect(body.visit).toMatchObject({
      activityTypes: ['scuba-diving', 'snorkelling'],
      activityOffers: [
        {
          id: 'o-1',
          name: 'Discovery dive',
          activityType: 'scuba-diving',
          durationHours: 3,
          minAge: 10,
          level: 'beginners',
          price: 80,
          childPrice: null,
        },
        {
          name: 'Boat trip',
          activityType: null,
          durationHours: null,
          minAge: null,
          level: null,
          price: 35,
          childPrice: 20,
        },
      ],
    })
    expect(() => checkAllowedBody(body, Businesses.fields, PARTNER_EDITABLE_FIELDS)).not.toThrow()
  })

  it('refuses a line with no name, no price, or a number out of range', () => {
    const draft = emptyDraft()
    draft.visit.activityOffers = [
      line({ price: '50' }),
      line({ name: 'Tandem jump' }),
      line({ name: 'Ride', price: '25', minAge: '120', durationHours: '0.1', childPrice: '0' }),
    ]
    const { problems } = buildListingPatch(emptyDraft(), draft, activities, OPTS)
    expect(problems).toEqual({
      'visit.activityOffers.0.name': 'required',
      'visit.activityOffers.1.price': 'number',
      'visit.activityOffers.2.minAge': 'number',
      'visit.activityOffers.2.durationHours': 'number',
      'visit.activityOffers.2.childPrice': 'number',
    })
  })

  it('refuses a line whose kind is no longer ticked', () => {
    const draft = emptyDraft()
    draft.visit.activityTypes = ['scuba-diving']
    draft.visit.activityOffers = [
      line({ name: 'Dive', activityType: 'scuba-diving', price: '80' }),
      line({ name: 'Snorkel', activityType: 'snorkelling', price: '35' }),
    ]
    const { problems } = buildListingPatch(emptyDraft(), draft, activities, OPTS)
    expect(problems).toEqual({ 'visit.activityOffers.1.activityType': 'unticked' })
  })

  it('sends no meeting point or duration for the whole listing', () => {
    const draft = emptyDraft()
    draft.visit.meetingPoint = 'Batroun port'
    draft.visit.durationHours = '2'
    const { body } = buildListingPatch(emptyDraft(), draft, activities, OPTS)
    const visit = (body.visit ?? {}) as Record<string, unknown>
    expect(visit).not.toHaveProperty('meetingPoint')
    expect(visit).not.toHaveProperty('durationHours')
  })

  it('takes the saved ids of the filled lines, in order', () => {
    const draft = emptyDraft()
    draft.visit.activityOffers = [
      line({ key: 'a', name: 'Dive', price: '80' }),
      line({ key: 'b' }),
      line({ key: 'c', name: 'Snorkel', price: '35' }),
    ]
    const next = adoptRowIds(draft, {
      visit: { activityOffers: [{ id: 'x-1' }, { id: 'x-2' }] },
    })
    expect(next.visit.activityOffers.map((row) => row.id)).toEqual(['x-1', null, 'x-2'])
  })
})
