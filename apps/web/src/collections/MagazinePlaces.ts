import {
  APIError,
  type CollectionBeforeChangeHook,
  type CollectionConfig,
  type Field,
} from 'payload'
import { printedDescriptionProblem } from '@vardenia/core/placement-copy'
import {
  isPageLayout,
  LISTING_GOVERNORATES,
  PAGE_LAYOUTS,
  PAGE_LAYOUT_LABELS,
} from '@vardenia/core'
import { isStaff, isStaffFieldLevel } from '../access/index'
import { guardPageLayout } from '../hooks/guardPageLayout'
import { GOVERNORATE_NAMES } from './Issues'
import { cityOptions } from './options'

/**
 * One place a business reserved in the printed magazine (1 December 2026).
 *
 * The Magazine Places form reserves one or more places on one form: each is a
 * row here, with its own issue, block (governorate, and city on an issue for
 * one governorate), layout, number, price and the description printed with
 * it. The business (the website listing, with its one partner account) and
 * its payment stay one: the form's reference, total, downpayment and rest are
 * on the business's submission, and every place of the form is paid with it.
 *
 * Written only by the form's services and the payment engine, with
 * overrideAccess: nobody creates one through the admin or the API, and only
 * the printed text and photo can be changed there, by staff. The number is
 * given back (set empty, kept in `releasedNumber`) when the form is rejected,
 * abandoned or lapses, exactly like a listing's own number used to be
 * (hooks/syncMagazinePlaces).
 *
 * Sample listings never get one: they reach their issues through their QR
 * codes only, and hold no number.
 */

const engineOnly = { read: isStaffFieldLevel, create: () => false, update: () => false }

const readOnly = (field: Field): Field =>
  ({
    ...field,
    access: engineOnly,
    admin: { ...(field as { admin?: object }).admin, readOnly: true },
  }) as Field

// A partial edit may omit pageLayout. Leave previously accepted text alone
// when staff change a payment, photo or other unrelated field.
const guardPrintedDescription: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
  const layout = originalDoc?.pageLayout ?? data.pageLayout
  if (
    isPageLayout(layout) &&
    typeof data.description === 'string' &&
    data.description !== originalDoc?.description
  ) {
    const problem = printedDescriptionProblem(layout, data.description)
    if (problem) throw new APIError(problem, 400, undefined, true)
  }
  return data
}

/**
 * The listing number rule of the businesses collection, for a place: a number
 * must be a slot of the place's own layout in its issue (hooks/guardPageLayout,
 * shared). The layout itself is written once and never changes.
 */
const guardSlot: CollectionBeforeChangeHook = (args) => guardPageLayout(args as never)

export const MagazinePlaces: CollectionConfig = {
  slug: 'magazine-places',
  labels: { singular: 'Magazine place', plural: 'Magazine places' },
  admin: {
    group: 'Magazine',
    useAsTitle: 'label',
    defaultColumns: ['label', 'business', 'issue', 'listingNumber', 'pageLayout', 'price'],
    description:
      'Every place a business reserved in the printed magazine through the form. A business can hold several places, in one issue or in several, all paid on its one reference. Staff can change the printed text and photo of a place here; everything else is set by the form and the payment buttons on the listing.',
  },
  access: {
    read: isStaff,
    // Only the form's services make a place, with overrideAccess.
    create: () => false,
    // Staff change the printed text and photo; field access keeps the rest.
    update: isStaff,
    // A place goes with its business (hooks/syncMagazinePlaces) or by the
    // "Remove this place" button, which also takes it off the total.
    delete: () => false,
  },
  // One number of one issue is one place. Postgres lets any number of empty
  // numbers (given back) sit in a unique index.
  indexes: [{ fields: ['issue', 'listingNumber'], unique: true }],
  hooks: { beforeChange: [guardSlot, guardPrintedDescription] },
  fields: [
    readOnly({
      // "All Lebanon 2026 · No. 362", written by the form so the admin's lists
      // and relationship pickers can name a place.
      name: 'label',
      type: 'text',
    }),
    readOnly({
      name: 'business',
      type: 'relationship',
      relationTo: 'businesses',
      required: true,
      index: true,
    }),
    readOnly({
      name: 'issue',
      label: 'Magazine issue',
      type: 'relationship',
      relationTo: 'issues',
      required: true,
      index: true,
    }),
    readOnly({
      // The block the place is in, as the issue decided it: the governorate of
      // an All Lebanon issue, or the issue's own governorate and a city.
      name: 'governorate',
      type: 'select',
      required: true,
      options: LISTING_GOVERNORATES.map((value) => ({
        label: GOVERNORATE_NAMES[value] ?? value,
        value,
      })),
    }),
    readOnly({ name: 'city', label: 'City', type: 'select', options: cityOptions }),
    readOnly({
      name: 'listingNumber',
      label: 'Listing number',
      type: 'number',
      min: 1,
      index: true,
      admin: {
        description:
          'The number in the printed magazine. Empty once given back (the form was rejected, abandoned or lapsed).',
      },
    }),
    readOnly({
      // The number a lapse or rejection gave back, so re-opening a lapsed form
      // can give it back again while nobody else holds it.
      name: 'releasedNumber',
      label: 'Number given back',
      type: 'number',
    }),
    readOnly({
      // Written once, when the form is started; guardPageLayout refuses a change.
      name: 'pageLayout',
      label: 'Page layout',
      type: 'select',
      required: true,
      options: PAGE_LAYOUTS.map((value) => ({ label: PAGE_LAYOUT_LABELS[value], value })),
    }),
    readOnly({
      // Where the slot sits in print ("Page 62, position 3"), copied at the start.
      name: 'page',
      type: 'text',
    }),
    readOnly({
      // This place's price and downpayment as they were when the form was
      // started: part of the business's total, never changed afterwards.
      name: 'price',
      type: 'number',
      min: 0,
      admin: { step: 0.01 },
    }),
    readOnly({ name: 'downpaymentAmount', type: 'number', min: 0, admin: { step: 0.01 } }),
    readOnly({
      // 1 for the place sent in the form's first fields, then in order.
      name: 'position',
      type: 'number',
      min: 1,
    }),
    {
      // What the magazine prints for this place, under the business's name and
      // category. Written in the form; staff may correct it before print.
      name: 'description',
      label: 'Printed description',
      type: 'textarea',
      access: { read: isStaffFieldLevel, create: () => false, update: isStaffFieldLevel },
    },
    {
      // The business ticked "Have Vardenia write my listing description"
      // (1 December 2026): the description above is empty on purpose. Staff
      // untick it once the text is written.
      name: 'writeDescription',
      label: 'Vardenia writes the description',
      type: 'checkbox',
      defaultValue: false,
      access: { read: isStaffFieldLevel, create: () => false, update: isStaffFieldLevel },
      admin: { description: 'The business asked for the description to be written for it.' },
    },
    {
      // Which listing prints this place (11 December 2026). Ticked: another
      // branch of the business's brand, made on the first publish with its
      // own listing and QR code (hooks/splitFormBranches). Otherwise the
      // place of "Same place as", or the business itself.
      name: 'newBranch',
      label: 'Another branch',
      type: 'checkbox',
      defaultValue: false,
      access: { read: isStaffFieldLevel, create: () => false, update: isStaffFieldLevel },
      admin: {
        description:
          'Ticked: on publish this place becomes its own branch, with its own listing and QR code, in the same brand.',
      },
    },
    {
      // The number (position) of an earlier place of the same form this one
      // prints with. Empty: the business itself, or its own branch if ticked.
      name: 'samePlaceAs',
      label: 'Same place as place no.',
      type: 'number',
      min: 1,
      access: { read: isStaffFieldLevel, create: () => false, update: isStaffFieldLevel },
      admin: {
        description: 'The position of an earlier place of this form that is the same branch.',
      },
    },
    {
      // The branch's address, from the form (optional).
      name: 'address',
      label: 'Branch address',
      type: 'textarea',
      maxLength: 300,
      access: { read: isStaffFieldLevel, create: () => false, update: isStaffFieldLevel },
    },
    {
      // A photo for this place only. Empty prints the listing's main photo.
      name: 'photo',
      label: 'Printed photo',
      type: 'upload',
      relationTo: 'media',
      access: { read: isStaffFieldLevel, create: () => false, update: isStaffFieldLevel },
      admin: { description: "Leave empty to print the listing's main photo." },
    },
  ],
}
