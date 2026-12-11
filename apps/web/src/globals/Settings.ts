import type { GlobalConfig, NumberFieldSingleValidation } from 'payload'
import { number } from 'payload/shared'
import { DEFAULT_MAX_GOLD_PER_CATEGORY, DEFAULT_MAX_PLATINUM } from '@vardenia/core'
import { isAdmin, isAdminFieldLevel, isStaff } from '../access/index'
import { clearListingsCache } from '../hooks/revalidateListings'
import { HIDEABLE_LABELS, HIDEABLE_PAGES } from '../lib/hideable-pages'

/**
 * Settings, in the admin: every number the team sets for the business, on one
 * page, in three sections.
 *
 * - Commission: the default rate venues pay on what their guests spent, and
 *   the rate for reading a receipt in pounds as dollars (core/booking-fees).
 * - Tiers: how many gold listings each category can hold, and how many platinum
 *   listings the home page shows, and so how many can be sold (core/tiers).
 * - Pages: standing pages hidden from the site while not ready (lib/hidden-pages).
 * - Accounts: a switch that pauses new customer sign-ups (lib/signups).
 *
 * These were two pages of one or two boxes each, one of them called
 * "Commissions" beside the billing screen of the same name, so the sidebar had
 * two "Commissions" that did different things. They are one page now, named
 * for what it holds, and the billing screen is "Monthly billing".
 *
 * Staff can read it, because the statements they draw up use it; only an
 * admin changes it, as with every other commercial setting.
 */

/** The most a band or a category's top can sensibly hold: two rows of a wide screen, many swipes on a phone. */
export const MAX_TIER_PLACES = 24

/**
 * A platinum limit that every platinum listing already sold still fits in.
 *
 * Lowering it below the platinum listings there are would leave some of them
 * paid for and off the home page, cut by name. So it is refused, with the way
 * out. Separate from the validator so the rule can be tested without a database.
 */
export function platinumFloorCheck(places: number, platinumListings: number): string | true {
  if (places >= platinumListings) return true
  return `There are ${platinumListings} platinum listings, so the home page needs at least ${platinumListings} places. Move ${platinumListings - places} of them to gold first.`
}

/** The category holding the most gold listings, and how many, or null when there are none. */
export function highestPerCategory(
  goldListings: { category?: unknown }[],
): { category: string; count: number } | null {
  const counts = new Map<string, number>()
  for (const { category } of goldListings) {
    if (typeof category !== 'string') continue
    counts.set(category, (counts.get(category) ?? 0) + 1)
  }
  let top: { category: string; count: number } | null = null
  for (const [category, count] of counts) {
    if (!top || count > top.count) top = { category, count }
  }
  return top
}

/** A gold limit that the fullest category already fits in. Refused otherwise, as for platinum. */
export function goldFloorCheck(
  places: number,
  fullest: { category: string; count: number } | null,
): string | true {
  if (!fullest || places >= fullest.count) return true
  return `The ${fullest.category} category has ${fullest.count} gold listings, so each category needs at least ${fullest.count} places. Move ${fullest.count - places} of them to silver first.`
}

/**
 * The price of one year in the magazine: at least 1 (lead decision, 24
 * November 2026: there are no free places). The payment engine also refuses
 * to count a balance without a price above 0.
 */
export const placePriceCheck = (value: unknown): true | string =>
  typeof value === 'number' && Number.isFinite(value) && value >= 1
    ? true
    : 'Enter the price of one year: 1 or more. Places are never free.'

export const validatePricePerYear: NumberFieldSingleValidation = async (value, options) => {
  const check = placePriceCheck(value)
  if (check !== true) return check
  return number(value, options)
}

/**
 * The website listing price (7 December 2026) may be left empty: the
 * website-only form then says it is not open yet. When set, 1 or more, like
 * a magazine place.
 */
export const validateWebsitePrice: NumberFieldSingleValidation = async (value, options) => {
  if (value === null || value === undefined) return true
  const check =
    typeof value === 'number' && Number.isFinite(value) && value >= 1
      ? true
      : 'Enter the price of one year: 1 or more, or leave it empty to close the form.'
  if (check !== true) return check
  return number(value, options)
}

export const validateMaxPlatinum: NumberFieldSingleValidation = async (value, options) => {
  const valid = await number(value, options)
  if (valid !== true) return valid
  if (value === null || value === undefined) return true
  const { totalDocs } = await options.req.payload.count({
    collection: 'businesses',
    // Drafts count: a platinum draft has been sold its place, as in fields/tier.
    where: { tier: { equals: 'platinum' } },
    overrideAccess: true,
    req: options.req,
  })
  return platinumFloorCheck(value, totalDocs)
}

export const validateMaxGold: NumberFieldSingleValidation = async (value, options) => {
  const valid = await number(value, options)
  if (valid !== true) return valid
  if (value === null || value === undefined) return true
  const { docs } = await options.req.payload.find({
    collection: 'businesses',
    where: { tier: { equals: 'gold' } },
    select: { category: true },
    depth: 0,
    pagination: false,
    overrideAccess: true,
    req: options.req,
  })
  return goldFloorCheck(value, highestPerCategory(docs))
}

/** Whether the list of hidden pages is different after a save, in any order. */
export function hiddenPagesChanged(before: unknown, after: unknown): boolean {
  const list = (value: unknown) => (Array.isArray(value) ? value.map(String) : []).sort().join(',')
  return list(before) !== list(after)
}

/**
 * Makes a change to the hidden pages show on the next view: drops the cached
 * list (lib/hidden-pages, tag "hidden-pages") and rebuilds every page, because
 * the header and footer on every page link to them. Only on that change, so
 * an ordinary save of a rate does not rebuild the whole site. Outside a Next
 * request (scripts, migrations) there is nothing cached, so a failure is fine.
 */
async function showHiddenPages() {
  try {
    const { revalidatePath, revalidateTag } = await import('next/cache')
    revalidateTag('hidden-pages', { expire: 0 })
    revalidatePath('/', 'layout')
  } catch {
    // Outside a Next request. Nothing is cached, so nothing needs clearing.
  }
}

export const Settings: GlobalConfig = {
  slug: 'settings',
  label: 'Site settings',
  admin: {
    group: 'Settings',
    description:
      'The numbers the business runs on, which pages are shown, and whether new accounts are open. Only an admin can change them; the team can read them.',
  },
  access: { read: isStaff, update: isAdmin },
  hooks: {
    // The platinum places decide the home page band, which is cached with the
    // listings: clear it so a new number shows on the next view.
    afterChange: [
      async ({ doc, previousDoc }) => {
        await clearListingsCache()
        if (hiddenPagesChanged(previousDoc?.hiddenPages, doc?.hiddenPages)) await showHiddenPages()
        return doc
      },
    ],
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Commission',
          description:
            'Each guest who books through Vardenia and comes is billed to the venue as a percentage of what they spent: the total on the receipt the guest sent, else what the venue entered, else what the guest says. Bills are prepared each month from Monthly billing.',
          fields: [
            {
              name: 'defaultRate',
              label: 'Commission rate (%)',
              type: 'number',
              min: 0,
              max: 100,
              admin: {
                step: 0.5,
                description:
                  'What every venue that takes bookings pays, unless its listing has a rate of its own (Commercial tab of the listing). Empty: nobody is billed.',
              },
            },
            {
              /**
               * For receipts in pounds. Commissions are billed in dollars and
               * the receipt's total comes first (core/billableAmount), so a
               * receipt in pounds needs a rate to count. Applied when the
               * receipt arrives, so a later change does not reprice a visit
               * already paid.
               */
              name: 'poundsPerDollar',
              label: 'Lebanese pounds per dollar',
              type: 'number',
              min: 0,
              admin: {
                step: 500,
                description:
                  "Today's rate, to read a guest's receipt in LBP as dollars. A receipt is converted on the day it arrives, so changing this later does not change visits already received. Empty: receipts in LBP are not used, and the venue's amount is billed instead.",
              },
            },
          ],
        },
        {
          label: 'Tiers',
          description:
            'Bronze is the website only, silver adds a page in the magazine, gold adds first place in its category, and platinum adds a place in the band at the top of the home page. Every silver listing comes before every bronze one. A listing tier is set on its Commercial tab.',
          fields: [
            {
              name: 'maxGoldPerCategory',
              label: 'Gold listings per category',
              type: 'number',
              min: 1,
              max: MAX_TIER_PLACES,
              admin: {
                step: 1,
                placeholder: String(DEFAULT_MAX_GOLD_PER_CATEGORY),
                description: `How many gold listings each category can hold at the top, and so how many can be sold per category. A listing cannot be moved to gold once its category is full, and the number cannot go below the gold listings in the fullest category. Platinum listings do not count. Empty: ${DEFAULT_MAX_GOLD_PER_CATEGORY}.`,
              },
              validate: validateMaxGold,
            },
            {
              name: 'maxPlatinum',
              label: 'Platinum listings on the home page',
              type: 'number',
              min: 1,
              max: MAX_TIER_PLACES,
              admin: {
                step: 1,
                placeholder: String(DEFAULT_MAX_PLATINUM),
                description: `How many platinum listings the home page shows, and so how many can be sold in all. A listing cannot be moved to platinum once they are all taken, and the number cannot go below the platinum listings there are. Empty: ${DEFAULT_MAX_PLATINUM}.`,
              },
              validate: validateMaxPlatinum,
            },
          ],
        },
        {
          label: 'Pages',
          description:
            'Take a page off the site while it is not ready: a standing page, the magazine, a section or the directory. A hidden page shows "not found", and its links disappear from the header, the footer, the sitemap and the main buttons that lead to it. Hiding the directory keeps its listings up, hiding Partner sign in only removes the footer link, and hiding Sign in only removes the sign-in and account links from the header. Privacy, Terms and Credits only leave the footer: those pages stay up, since the sign-up form links to Privacy and Terms.',
          fields: [
            {
              // Read by lib/hidden-pages, for the page routes, the header,
              // the footer and the sitemap.
              name: 'hiddenPages',
              label: 'Hidden pages',
              type: 'select',
              hasMany: true,
              options: HIDEABLE_PAGES.map((value) => ({ label: HIDEABLE_LABELS[value], value })),
              admin: {
                description:
                  'Pick the pages to hide. Remove one from the list to show it again. Takes effect on the next view.',
              },
            },
          ],
        },
        {
          label: 'Magazine places',
          description:
            'The Magazine Places form: how much of the price is paid first (the downpayment; the price itself is set per layout on each issue) and the deadlines for both payments, how long it lasts, how long an unfinished form is held. Read by lib/place-settings; the price, downpayment, deadlines and term are copied onto each submission when the owner sends the form, so changing them never rewrites one already sent.',
          fields: [
            {
              name: 'magazinePlaces',
              type: 'group',
              // Only an admin reads or changes these (the global itself is
              // staff-readable).
              access: { read: isAdminFieldLevel, update: isAdminFieldLevel },
              fields: [
                {
                  name: 'pricePerYear',
                  label: 'Price per year',
                  type: 'number',
                  min: 1,
                  defaultValue: 1000,
                  admin: {
                    // Prices are set per layout on each issue now. Hidden, not
                    // removed: old drafts and submissions without a layout still
                    // fall back to this value (lib/place-settings), and the stored
                    // number stays as it is.
                    hidden: true,
                    description: 'The full price of one year in the magazine. At least 1.',
                  },
                  validate: validatePricePerYear,
                },
                {
                  name: 'currency',
                  label: 'Currency',
                  type: 'text',
                  defaultValue: 'USD',
                  admin: {
                    description:
                      'The currency of the price, as a three-letter code. USD is shown as $ in the emails.',
                  },
                },
                {
                  name: 'termMonths',
                  label: 'Contract length (months)',
                  type: 'number',
                  min: 1,
                  defaultValue: 12,
                  admin: {
                    description:
                      'How long a published place stays listed. The contract starts the day it is published.',
                  },
                },
                {
                  name: 'downpaymentPercent',
                  label: 'Downpayment (percent of the price)',
                  type: 'number',
                  min: 0.01,
                  max: 100,
                  defaultValue: 50,
                  admin: {
                    description:
                      'Percent of the price paid first, before the team reviews the place. 50 = half.',
                  },
                },
                {
                  // Hours, not days (1 December 2026): staff may give less than
                  // a day. 168 = 7 days, 24 = 1 day, 12 = half a day.
                  name: 'downpaymentDeadlineHours',
                  label: 'Hours to pay the downpayment',
                  type: 'number',
                  min: 1,
                  defaultValue: 168,
                  admin: {
                    step: 1,
                    description:
                      'Hours after the form is sent to pay the downpayment. After that the number is released. 168 = 7 days, 48 = 2 days, 24 = 1 day, 12 = half a day.',
                  },
                },
                {
                  // Minutes, not days (2 December 2026): the deadline is in
                  // hours, so the reminder must be able to be set in the same
                  // range. 7200 = 5 days, 1440 = 1 day.
                  name: 'downpaymentReminderMinutes',
                  label: 'Downpayment reminder (minutes)',
                  type: 'number',
                  min: 0,
                  defaultValue: 7200,
                  admin: {
                    step: 1,
                    description:
                      'Minutes after the form is sent when the one downpayment reminder goes out. 7200 = 5 days, 1440 = 1 day, 60 = 1 hour. 0: no reminder. Not sent when it would come on or after the deadline. Reminders go out in a check that runs every 15 minutes, so it can be up to 15 minutes late.',
                  },
                },
                {
                  name: 'balanceDeadlineDays',
                  label: 'Days to pay the rest',
                  type: 'number',
                  min: 1,
                  defaultValue: 30,
                  admin: {
                    description:
                      'Days after the place is accepted to pay the rest. After that it is rejected for not paying.',
                  },
                },
                {
                  name: 'balanceReminderDaysBefore',
                  label: 'Reminder for the rest (days before)',
                  type: 'number',
                  min: 0,
                  defaultValue: 3,
                  admin: {
                    description:
                      'How many days before the deadline for the rest the reminder goes out. 0: no reminder.',
                  },
                },
                {
                  name: 'holdMinutes',
                  label: 'Hold an unfinished form (minutes)',
                  type: 'number',
                  min: 1,
                  defaultValue: 30,
                  admin: {
                    description:
                      'How long an unfinished form keeps its page number while nobody touches it. After that the number is released.',
                  },
                },
                {
                  name: 'termsVersion',
                  label: 'Terms version',
                  type: 'text',
                  defaultValue: '2026-11-24',
                  admin: {
                    description:
                      'A label for the terms owners agree to, copied onto each form when it is sent. Change it whenever the terms text changes, for example to the date of the change.',
                  },
                },
              ],
            },
          ],
        },
        {
          label: 'Website listings',
          description:
            'The website-only form (no magazine page, tier Bronze). The owner pays the full price in one payment, by Whish or in cash, within the downpayment hours of the Magazine places tab; then the team reviews it. Currency, contract length, payment hours and reminder are the Magazine places ones. The price is copied onto each form when it is sent.',
          fields: [
            {
              name: 'websiteListing',
              type: 'group',
              // Only an admin reads or changes it, like the magazine prices.
              access: { read: isAdminFieldLevel, update: isAdminFieldLevel },
              fields: [
                {
                  name: 'price',
                  label: 'Price per year',
                  type: 'number',
                  min: 1,
                  admin: {
                    description:
                      'The full price of one year on the website, paid in one payment. Leave empty to close the website-only form (it then says it is not open yet).',
                  },
                  validate: validateWebsitePrice,
                },
                {
                  // Read by lib/place-settings (firstPaymentHours), 8 December 2026.
                  name: 'paymentHours',
                  label: 'Hours to pay',
                  type: 'number',
                  min: 1,
                  defaultValue: 72,
                  admin: {
                    step: 1,
                    description:
                      'Hours after the website-only form is sent to pay the full price. After that the form lapses. 72 = 3 days, 48 = 2 days, 24 = 1 day.',
                  },
                },
              ],
            },
          ],
        },
        {
          // Brands and branches PRD, step 2 (11 December 2026). Read by
          // lib/place-settings (branchSettingsFrom) for lib/branches and the
          // partner Add-ons page, which never shows the price.
          label: 'Branches',
          description:
            'Restaurant branches an owner adds from their dashboard. Each owner adds some branches free for each brand they run; every branch beyond that is a yearly add-on, paid like a website-only listing (in one payment, within the Website listings hours) and reviewed by the team.',
          fields: [
            {
              name: 'branchAddOns',
              type: 'group',
              access: { read: isAdminFieldLevel, update: isAdminFieldLevel },
              fields: [
                {
                  name: 'freeBranches',
                  label: 'Free branches per owner per brand',
                  type: 'number',
                  min: 0,
                  max: 20,
                  defaultValue: 2,
                  admin: {
                    step: 1,
                    description:
                      'Branches an owner adds free for each brand, besides their first listing. 2 means the third added branch is paid.',
                  },
                },
                {
                  name: 'extraBranchPrice',
                  label: 'Extra branch price per year',
                  type: 'number',
                  min: 1,
                  admin: {
                    description:
                      'The price of one extra branch for one year, in the Magazine places currency. Leave empty to stop owners adding branches beyond the free ones (they are told to contact the team).',
                  },
                },
              ],
            },
          ],
        },
        {
          label: 'Accounts',
          description:
            'Whether readers can open a new account on the site. Everyone who already has one can still sign in, book and reset a password.',
          fields: [
            {
              // Read by lib/signups, for /auth/signup and the sign-up page.
              name: 'signupsPaused',
              label: 'Pause new accounts',
              type: 'checkbox',
              defaultValue: false,
              admin: {
                description:
                  'Ticked: nobody can create an account, and the sign-up page says so. A booking needs an account, so new readers cannot book until this is unticked. Takes effect at once.',
              },
            },
          ],
        },
      ],
    },
  ],
}
