import { DEFAULT_LOCALE } from '@vardenia/i18n'
import type { Payload, PayloadRequest } from 'payload'

/**
 * The "Magazine places" settings (globals/Settings, tab Magazine places), with
 * the defaults filled in. Read by the start and finish services of the
 * Magazine Places form and by the payment engine (lib/place-payments).
 *
 * Two-stage payment (spec v4, 24 November 2026): the owner pays a downpayment
 * (a percent of the price) within `downpaymentDeadlineHours` of finishing the
 * form (hours since 1 December 2026, so staff can give less than a day), and the rest within `balanceDeadlineDays` of being accepted. The single
 * `paymentDeadlineDays` of the first version is gone.
 */
export interface PlaceSettings {
  pricePerYear: number
  currency: string
  termMonths: number
  /** Percent of the price paid first, above 0 and at most 100. */
  downpaymentPercent: number
  /** Hours after the form is finished to pay the downpayment. */
  downpaymentDeadlineHours: number
  /** Minutes after the finish of the one downpayment reminder; 0 = none. */
  downpaymentReminderMinutes: number
  /** Days after acceptance to pay the rest. */
  balanceDeadlineDays: number
  /** How many days before the balance deadline the reminder goes; 0 = none. */
  balanceReminderDaysBefore: number
  holdMinutes: number
  termsVersion: string
  /**
   * The website-only listing's price for one year (Settings, Website listings
   * tab, 7 December 2026), paid in full. Null while unset: the website-only
   * form is closed then. No default on purpose: prices live in the Settings
   * and the PDFs, never in the code.
   */
  websitePrice: number | null
  /**
   * Hours after the website-only form is sent to pay the full price (Settings,
   * Website listings tab, 8 December 2026). Its own setting: the magazine's
   * downpayment hours no longer apply to it.
   */
  websitePaymentHours: number
  /**
   * Branches an owner adds free for each brand (Settings, Branches tab, 11
   * December 2026; brands and branches PRD). 2 unless set.
   */
  freeBranches: number
  /**
   * One extra branch for one year, beyond the free ones. Null while unset:
   * owners are then told to contact the team for more branches. Never shown
   * to owners on the site.
   */
  extraBranchPrice: number | null
}

export const DEFAULT_PLACE_SETTINGS: PlaceSettings = {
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
}

const positiveInt = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : fallback

/** A whole number of days where 0 is meaningful ("no reminder"). */
const wholeDays = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : fallback

const text = (value: unknown, fallback: string) =>
  typeof value === 'string' && value.trim() ? value.trim() : fallback

/**
 * The downpayment reminder (minutes after the finish) must come before the
 * deadline (in minutes): on or after it there is no reminder, 0.
 */
const reminderWithin = (minutes: number, deadlineMinutes: number) =>
  minutes < deadlineMinutes ? minutes : 0

/** The balance reminder (days before its deadline): at most deadline - 1, 0 = none. */
const reminderBefore = (value: number, deadlineDays: number) =>
  Math.max(0, Math.min(value, deadlineDays - 1))

/** The website listing price: a number of at least 1, else null (the form is closed). */
function websitePriceFrom(raw: unknown): number | null {
  const price = (raw as { websiteListing?: { price?: unknown } } | null)?.websiteListing?.price
  return typeof price === 'number' && Number.isFinite(price) && price >= 1 ? price : null
}

/** The website listing's hours to pay: a whole number of at least 1, else the default. */
function websitePaymentHoursFrom(raw: unknown): number {
  const hours = (raw as { websiteListing?: { paymentHours?: unknown } } | null)?.websiteListing
    ?.paymentHours
  return positiveInt(hours, DEFAULT_PLACE_SETTINGS.websitePaymentHours)
}

/** The branch add-on settings: the free count (0 to 20) and the extra branch price. */
function branchSettingsFrom(
  raw: unknown,
): Pick<PlaceSettings, 'freeBranches' | 'extraBranchPrice'> {
  const g = (
    raw as { branchAddOns?: { freeBranches?: unknown; extraBranchPrice?: unknown } } | null
  )?.branchAddOns
  const free = g?.freeBranches
  const price = g?.extraBranchPrice
  return {
    freeBranches:
      typeof free === 'number' && Number.isInteger(free) && free >= 0 && free <= 20
        ? free
        : DEFAULT_PLACE_SETTINGS.freeBranches,
    extraBranchPrice:
      typeof price === 'number' && Number.isFinite(price) && price >= 1 ? price : null,
  }
}

/**
 * Hours to make the first payment on this form: the full price on the
 * website-only form, the downpayment on the magazine one.
 */
export const firstPaymentHours = (settings: PlaceSettings, plan: unknown): number =>
  plan === 'website' ? settings.websitePaymentHours : settings.downpaymentDeadlineHours

/** Pure: turns whatever the global holds (or null) into complete settings. */
export function placeSettingsFrom(raw: unknown): PlaceSettings {
  const g = ((raw as { magazinePlaces?: Record<string, unknown> } | null)?.magazinePlaces ??
    {}) as Record<string, unknown>
  const d = DEFAULT_PLACE_SETTINGS
  const downpaymentDeadlineHours = positiveInt(
    g.downpaymentDeadlineHours,
    d.downpaymentDeadlineHours,
  )
  const balanceDeadlineDays = positiveInt(g.balanceDeadlineDays, d.balanceDeadlineDays)
  return {
    pricePerYear:
      typeof g.pricePerYear === 'number' && Number.isFinite(g.pricePerYear) && g.pricePerYear >= 1
        ? g.pricePerYear
        : d.pricePerYear,
    currency: text(g.currency, d.currency).toUpperCase(),
    termMonths: positiveInt(g.termMonths, d.termMonths),
    downpaymentPercent:
      typeof g.downpaymentPercent === 'number' &&
      Number.isFinite(g.downpaymentPercent) &&
      g.downpaymentPercent > 0 &&
      g.downpaymentPercent <= 100
        ? g.downpaymentPercent
        : d.downpaymentPercent,
    downpaymentDeadlineHours,
    downpaymentReminderMinutes: reminderWithin(
      wholeDays(g.downpaymentReminderMinutes, d.downpaymentReminderMinutes),
      downpaymentDeadlineHours * 60,
    ),
    balanceDeadlineDays,
    balanceReminderDaysBefore: reminderBefore(
      wholeDays(g.balanceReminderDaysBefore, d.balanceReminderDaysBefore),
      balanceDeadlineDays,
    ),
    holdMinutes: positiveInt(g.holdMinutes, d.holdMinutes),
    termsVersion: text(g.termsVersion, d.termsVersion),
    websitePrice: websitePriceFrom(raw),
    websitePaymentHours: websitePaymentHoursFrom(raw),
    ...branchSettingsFrom(raw),
  }
}

/**
 * Read with access overridden, because the public form needs the price and the
 * number. Never throws: an unreadable setting falls back to the defaults.
 */
export async function getPlaceSettings(
  payload: Payload,
  req?: PayloadRequest,
): Promise<PlaceSettings> {
  const raw = await payload
    // A named locale: inside a request read with locale 'all' (lib/branches)
    // the global would otherwise come back with every language.
    .findGlobal({
      slug: 'settings',
      depth: 0,
      overrideAccess: true,
      locale: DEFAULT_LOCALE,
      ...(req ? { req } : {}),
    })
    .catch(() => null)
  return placeSettingsFrom(raw)
}
