import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'
import {
  DEFAULT_PLACE_SETTINGS,
  firstPaymentHours,
  getPlaceSettings,
  placeSettingsFrom,
} from './place-settings'

describe('placeSettingsFrom', () => {
  it('has the agreed defaults', () => {
    expect(DEFAULT_PLACE_SETTINGS).toEqual({
      pricePerYear: 1000,
      currency: 'USD',
      termMonths: 12,
      downpaymentPercent: 50,
      downpaymentDeadlineHours: 168,
      downpaymentReminderMinutes: 7200,
      balanceDeadlineDays: 30,
      balanceReminderDaysBefore: 3,
      holdMinutes: 30,
      termsVersion: '2026-11-24',
      websitePrice: null,
      websitePaymentHours: 72,
      freeBranches: 2,
      extraBranchPrice: null,
    })
  })

  it('uses the defaults when nothing is set', () => {
    for (const raw of [null, undefined, {}, { magazinePlaces: null }, { magazinePlaces: {} }]) {
      expect(placeSettingsFrom(raw)).toEqual(DEFAULT_PLACE_SETTINGS)
    }
  })

  it('uses what an admin saved', () => {
    expect(
      placeSettingsFrom({
        magazinePlaces: {
          pricePerYear: 35,
          currency: 'eur',
          termMonths: 6,
          downpaymentPercent: 25,
          downpaymentDeadlineHours: 240,
          downpaymentReminderMinutes: 11520,
          balanceDeadlineDays: 60,
          balanceReminderDaysBefore: 5,
          holdMinutes: 15,
          termsVersion: '2027-01',
        },
      }),
    ).toEqual({
      pricePerYear: 35,
      currency: 'EUR',
      termMonths: 6,
      downpaymentPercent: 25,
      downpaymentDeadlineHours: 240,
      downpaymentReminderMinutes: 11520,
      balanceDeadlineDays: 60,
      balanceReminderDaysBefore: 5,
      holdMinutes: 15,
      termsVersion: '2027-01',
      websitePrice: null,
      websitePaymentHours: 72,
      freeBranches: 2,
      extraBranchPrice: null,
    })
  })

  it('reads the website listing price, and nothing below 1 (the form is closed then)', () => {
    expect(placeSettingsFrom({ websiteListing: { price: 120 } }).websitePrice).toBe(120)
    expect(placeSettingsFrom({ websiteListing: { price: 0.5 } }).websitePrice).toBeNull()
    expect(placeSettingsFrom({ websiteListing: { price: null } }).websitePrice).toBeNull()
    expect(placeSettingsFrom({ websiteListing: { price: '120' } }).websitePrice).toBeNull()
    expect(placeSettingsFrom(null).websitePrice).toBeNull()
  })

  it('reads the branch add-ons (11 December 2026), with safe defaults', () => {
    const saved = placeSettingsFrom({ branchAddOns: { freeBranches: 3, extraBranchPrice: 150 } })
    expect(saved.freeBranches).toBe(3)
    expect(saved.extraBranchPrice).toBe(150)
    expect(placeSettingsFrom({ branchAddOns: { freeBranches: 0 } }).freeBranches).toBe(0)
    expect(placeSettingsFrom({ branchAddOns: { freeBranches: -1 } }).freeBranches).toBe(2)
    expect(placeSettingsFrom({ branchAddOns: { extraBranchPrice: 0 } }).extraBranchPrice).toBeNull()
    expect(placeSettingsFrom(null).extraBranchPrice).toBeNull()
  })

  it('never reads a free year (price below 1 falls back), and ignores unusable numbers', () => {
    expect(placeSettingsFrom({ magazinePlaces: { pricePerYear: 0 } }).pricePerYear).toBe(1000)
    expect(placeSettingsFrom({ magazinePlaces: { pricePerYear: 0.5 } }).pricePerYear).toBe(1000)
    expect(placeSettingsFrom({ magazinePlaces: { pricePerYear: 1 } }).pricePerYear).toBe(1)
    const bad = placeSettingsFrom({
      magazinePlaces: {
        pricePerYear: -1,
        termMonths: 0,
        downpaymentPercent: 0,
        downpaymentDeadlineHours: 2.5,
        downpaymentReminderMinutes: -1,
        balanceDeadlineDays: '30',
        // 0 is valid ("no reminder"); a negative number is not.
        balanceReminderDaysBefore: -3,
        holdMinutes: '30',
        currency: '',
      },
    })
    expect(bad).toEqual(DEFAULT_PLACE_SETTINGS)
  })
})

describe('placeSettingsFrom: percent and reminders', () => {
  it('takes a percent above 0 up to 100, decimals allowed', () => {
    expect(
      placeSettingsFrom({ magazinePlaces: { downpaymentPercent: 100 } }).downpaymentPercent,
    ).toBe(100)
    expect(
      placeSettingsFrom({ magazinePlaces: { downpaymentPercent: 12.5 } }).downpaymentPercent,
    ).toBe(12.5)
    for (const bad of [0, -5, 101, Number.NaN, '50', null]) {
      expect(
        placeSettingsFrom({ magazinePlaces: { downpaymentPercent: bad } }).downpaymentPercent,
      ).toBe(50)
    }
  })

  it('drops a reminder that would come on or after its deadline', () => {
    const s = placeSettingsFrom({
      magazinePlaces: {
        downpaymentDeadlineHours: 96,
        downpaymentReminderMinutes: 4 * 1440,
        balanceDeadlineDays: 3,
        balanceReminderDaysBefore: 3,
      },
    })
    // Minute 5760 of a 96-hour (5760-minute) deadline is the deadline itself: none.
    expect(s.downpaymentReminderMinutes).toBe(0)
    // 3 days before a 3-day deadline is the day it starts: the latest useful day instead.
    expect(s.balanceReminderDaysBefore).toBe(2)
    // A reminder one minute before the deadline still comes.
    expect(
      placeSettingsFrom({
        magazinePlaces: { downpaymentDeadlineHours: 96, downpaymentReminderMinutes: 5759 },
      }).downpaymentReminderMinutes,
    ).toBe(5759)
    // A one-day balance deadline leaves no room for a reminder: 0 means none.
    const tight = placeSettingsFrom({ magazinePlaces: { balanceDeadlineDays: 1 } })
    expect(tight.balanceReminderDaysBefore).toBe(0)
    // Less than a day is fine now: a 12-hour deadline with a 60-minute reminder.
    const hours = placeSettingsFrom({
      magazinePlaces: { downpaymentDeadlineHours: 12, downpaymentReminderMinutes: 60 },
    })
    expect(hours.downpaymentDeadlineHours).toBe(12)
    expect(hours.downpaymentReminderMinutes).toBe(60)
    // The 5-day default does not fit a 36-hour deadline: none.
    expect(
      placeSettingsFrom({ magazinePlaces: { downpaymentDeadlineHours: 36 } })
        .downpaymentReminderMinutes,
    ).toBe(0)
  })

  it('keeps a reminder set to 0 (no reminder), as the admin help says', () => {
    const s = placeSettingsFrom({
      magazinePlaces: { downpaymentReminderMinutes: 0, balanceReminderDaysBefore: 0 },
    })
    expect(s.downpaymentReminderMinutes).toBe(0)
    expect(s.balanceReminderDaysBefore).toBe(0)
    for (const bad of [-1, 2.5, '3', null]) {
      expect(
        placeSettingsFrom({ magazinePlaces: { downpaymentReminderMinutes: bad } })
          .downpaymentReminderMinutes,
      ).toBe(7200)
    }
  })

  it('no longer has the single payment deadline', () => {
    expect(
      'paymentDeadlineDays' in placeSettingsFrom({ magazinePlaces: { paymentDeadlineDays: 3 } }),
    ).toBe(false)
  })
})

describe('getPlaceSettings', () => {
  it('reads the global with access overridden', async () => {
    const findGlobal = vi.fn().mockResolvedValue({ magazinePlaces: { pricePerYear: 25 } })
    const out = await getPlaceSettings({ findGlobal } as unknown as Payload)
    expect(out.pricePerYear).toBe(25)
    expect(findGlobal).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'settings', overrideAccess: true }),
    )
  })

  it('falls back to the defaults when the read fails', async () => {
    const findGlobal = vi.fn().mockRejectedValue(new Error('db down'))
    expect(await getPlaceSettings({ findGlobal } as unknown as Payload)).toEqual(
      DEFAULT_PLACE_SETTINGS,
    )
  })
})

describe('the website-only form has its own time to pay (8 December 2026)', () => {
  it('reads Hours to pay, 72 when empty or unusable', () => {
    expect(placeSettingsFrom({ websiteListing: { paymentHours: 48 } }).websitePaymentHours).toBe(48)
    expect(placeSettingsFrom({ websiteListing: { paymentHours: null } }).websitePaymentHours).toBe(
      72,
    )
    expect(placeSettingsFrom({ websiteListing: { paymentHours: 0 } }).websitePaymentHours).toBe(72)
    expect(placeSettingsFrom(null).websitePaymentHours).toBe(72)
  })

  it('uses it for website forms and the downpayment hours for magazine ones', () => {
    const settings = placeSettingsFrom({
      magazinePlaces: { downpaymentDeadlineHours: 168 },
      websiteListing: { paymentHours: 24 },
    })
    expect(firstPaymentHours(settings, 'website')).toBe(24)
    expect(firstPaymentHours(settings, 'magazine')).toBe(168)
    expect(firstPaymentHours(settings, null)).toBe(168)
  })
})
