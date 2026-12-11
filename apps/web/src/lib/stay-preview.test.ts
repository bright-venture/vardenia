import { describe, expect, it } from 'vitest'
import { emptyDraft } from './partner-listing-edit'
import { nextThursday, stayPreview } from './stay-preview'

/** "Check your prices" on the owner's Stay prices form (10 December 2026). */

const draft = (over: Partial<ReturnType<typeof emptyDraft>['stay']> = {}) => ({
  ...emptyDraft().stay,
  nightlyPrice: '200',
  includedGuests: '4',
  extraGuestFee: '25',
  ...over,
})

describe('stayPreview', () => {
  it('lists each night with its rate, then extra guests, cleaning and the total', () => {
    // Thursday 17 December 2026, 3 nights, 6 guests.
    const preview = stayPreview(draft({ weekendPrice: '260', cleaningFee: '40' }), {
      checkIn: '2026-12-17',
      nights: 3,
      guests: 6,
    })
    expect(preview).toMatchObject({
      ok: true,
      nights: [
        { day: '2026-12-17', price: 200, rate: 'standard' },
        { day: '2026-12-18', price: 260, rate: 'weekend' },
        { day: '2026-12-19', price: 260, rate: 'weekend' },
      ],
      extra: { guests: 2, nights: 3, fee: 25, amount: 150 },
      cleaningFee: 40,
      total: 200 + 260 + 260 + 150 + 40,
      emptyNights: [],
    })
  })

  it('names the season that priced a night', () => {
    const preview = stayPreview(
      draft({
        seasons: [
          {
            key: 's',
            id: null,
            label: 'Ski season',
            startsOn: '2027-01-01',
            endsOn: '2027-03-15',
            nightlyPrice: '300',
            weekendPrice: '',
          },
        ],
      }),
      { checkIn: '2026-12-31', nights: 2, guests: 2 },
    )
    expect(preview).toMatchObject({
      ok: true,
      nights: [
        { rate: 'standard', price: 200 },
        { rate: 'season', price: 300, seasonLabel: 'Ski season' },
      ],
      total: 500,
    })
  })

  it('prices a package chosen instead of the nights, still adding cleaning', () => {
    const preview = stayPreview(
      draft({
        cleaningFee: '40',
        packages: [
          {
            key: 'p',
            id: null,
            label: 'Weekend with breakfast',
            description: '',
            price: '500',
            unit: 'per-stay',
            active: true,
            nights: '',
            arrivalDay: '',
            availableFrom: '',
            availableTo: '',
          },
        ],
      }),
      { checkIn: '2026-12-18', nights: 2, guests: 2, packageKey: 'p' },
    )
    expect(preview).toMatchObject({
      ok: true,
      nights: [],
      package: { label: 'Weekend with breakfast', amount: 500 },
      total: 540,
    })
  })

  it('shows the nights kept empty for cleaning', () => {
    // Monday 21 and Tuesday 22 December; leaving Wednesday 23.
    const one = stayPreview(draft({ cleaningNights: '1' }), {
      checkIn: '2026-12-21',
      nights: 2,
      guests: 2,
    })
    expect(one).toMatchObject({ emptyNights: ['2026-12-20', '2026-12-23'] })
    const two = stayPreview(draft({ cleaningNights: '2' }), {
      checkIn: '2026-12-21',
      nights: 2,
      guests: 2,
    })
    expect(two).toMatchObject({
      emptyNights: ['2026-12-19', '2026-12-20', '2026-12-23', '2026-12-24'],
    })
  })

  it('explains why there is no total', () => {
    expect(
      stayPreview(draft({ nightlyPrice: '' }), { checkIn: '2026-12-21', nights: 2, guests: 2 }),
    ).toEqual({
      ok: false,
      reason: 'no-price',
    })
    expect(
      stayPreview(draft({ minNights: '3' }), { checkIn: '2026-12-21', nights: 2, guests: 2 }),
    ).toEqual({ ok: false, reason: 'below-min-nights' })
    expect(
      stayPreview(draft({ maxGuests: '4' }), { checkIn: '2026-12-21', nights: 2, guests: 5 }),
    ).toEqual({ ok: false, reason: 'above-max-guests' })
  })
})

describe('nextThursday', () => {
  it('is the coming Thursday, never today', () => {
    expect(nextThursday('2026-12-10')).toBe('2026-12-17') // a Thursday
    expect(nextThursday('2026-12-11')).toBe('2026-12-17')
    expect(nextThursday('2026-12-14')).toBe('2026-12-17')
  })
})

describe('stayPreview with package rules (10 December 2026)', () => {
  const withRules = draft({
    packages: [
      {
        key: 'p',
        id: null,
        label: 'Weekend with breakfast',
        description: '',
        price: '500',
        unit: 'per-stay',
        active: true,
        nights: '2',
        arrivalDay: '5',
        availableFrom: '',
        availableTo: '',
      },
    ],
  })
  it('prices a Friday, 2-night stay and refuses others', () => {
    const ask = (checkIn: string, nights: number) =>
      stayPreview(withRules, { checkIn, nights, guests: 2, packageKey: 'p' })
    expect(ask('2026-12-18', 2)).toMatchObject({ ok: true, total: 500 })
    expect(ask('2026-12-18', 3)).toEqual({ ok: false, reason: 'package-nights' })
    expect(ask('2026-12-17', 2)).toEqual({ ok: false, reason: 'package-arrival-day' })
  })
})
