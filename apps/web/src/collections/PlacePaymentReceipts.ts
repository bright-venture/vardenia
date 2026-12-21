import { APIError, type CollectionBeforeOperationHook, type CollectionConfig } from 'payload'
import { isAdmin, isStaff } from '../access/index'
import { unguessableFilename } from '../hooks/unguessableFilename'
import { limitUploadSize } from '../hooks/limitUploadSize'

/**
 * A receipt staff upload for one payment of a business form (the downpayment
 * or the rest), and email to the owner (lib/place-payment-receipt).
 *
 * The only use of it is to be sent: the owner never reads it here, and it is
 * not shown on any public page. So it is private like the guest receipts
 * (same bucket, own prefix; payload.config.ts) and only staff can read or add
 * one. It points at the money line by `entryId`, rather than the money line
 * pointing at it, because the payment lines are append only (collections/
 * Businesses): adding or replacing a receipt later never edits one.
 *
 * Undoing a money line marks its receipts `voided` (lib/place-payments); a
 * voided receipt is kept, never sent again.
 */

/** Under Netlify's request body limit (about 6 MB): the file goes through the server. */
export const PAYMENT_RECEIPT_MAX_BYTES = 4 * 1024 * 1024

export const PAYMENT_RECEIPT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]

/** Same rule as the guest receipts: no local disk in production. */
export const requirePaymentReceiptStorage: CollectionBeforeOperationHook = ({
  operation,
  args,
}) => {
  if (operation !== 'create') return args
  if (process.env.NODE_ENV === 'production' && !process.env.S3_RECEIPTS_BUCKET?.trim()) {
    throw new APIError('Receipt storage is not set up (S3_RECEIPTS_BUCKET).', 503)
  }
  return args
}

export const PlacePaymentReceipts: CollectionConfig = {
  slug: 'place-payment-receipts',
  labels: { singular: 'Payment receipt', plural: 'Payment receipts' },
  admin: {
    group: 'Magazine',
    useAsTitle: 'filename',
    defaultColumns: ['filename', 'business', 'entryType', 'sentAt', 'voided'],
    description:
      'Receipts staff send to a business owner for a payment. Private: only staff can open one.',
  },
  access: {
    read: isStaff,
    create: isStaff,
    update: isAdmin,
    delete: isAdmin,
  },
  hooks: {
    beforeOperation: [
      requirePaymentReceiptStorage,
      limitUploadSize(PAYMENT_RECEIPT_MAX_BYTES, 'A receipt'),
      unguessableFilename,
    ],
  },
  upload: {
    // Outside `public/`: never a static file (see Receipts).
    staticDir: 'private/place-payment-receipts',
    mimeTypes: PAYMENT_RECEIPT_MIME_TYPES,
  },
  fields: [
    {
      /*
       * Where the file sits in the private bucket, and the folder it is kept in.
       * The storage plugin adds both fields itself, but only when the receipts
       * bucket is set, which made the table's columns depend on an environment
       * variable (the same trap as collections/Receipts). Declared here so they
       * always exist; the plugin replaces them with its own copies when it runs.
       */
      name: '_objectKey',
      type: 'text',
      admin: { hidden: true, readOnly: true },
    },
    {
      name: 'prefix',
      type: 'text',
      defaultValue: 'place-payment-receipts',
      admin: { hidden: true, readOnly: true },
    },
    {
      name: 'business',
      type: 'relationship',
      relationTo: 'businesses',
      required: true,
      index: true,
    },
    {
      // The id of the money line (businesses.submission.payments[].id).
      name: 'entryId',
      type: 'text',
      required: true,
      index: true,
    },
    {
      name: 'entryType',
      type: 'select',
      required: true,
      options: [
        { label: 'Downpayment', value: 'downpayment' },
        { label: 'Rest of the price', value: 'balance' },
      ],
    },
    {
      name: 'sentAt',
      type: 'date',
      admin: {
        date: { pickerAppearance: 'dayAndTime' },
        description: 'The last time it was emailed to the owner.',
      },
    },
    { name: 'sentBy', type: 'relationship', relationTo: 'users' },
    {
      name: 'voided',
      type: 'checkbox',
      defaultValue: false,
      admin: { description: 'Set when the payment it belongs to is undone. Never sent again.' },
    },
    { name: 'voidedAt', type: 'date', admin: { date: { pickerAppearance: 'dayAndTime' } } },
  ],
}
