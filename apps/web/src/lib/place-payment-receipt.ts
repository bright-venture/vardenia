import type { Payload } from 'payload'
import { isStaffUser } from '../access/index'
import {
  PAYMENT_RECEIPT_MAX_BYTES,
  PAYMENT_RECEIPT_MIME_TYPES,
} from '../collections/PlacePaymentReceipts'
import { ENGINE_HISTORY_KEY } from '../hooks/recordSubmissionHistory'
import { siteOrigin } from './auth-email'
import { emailLocaleFor, type NotifyBusiness } from './place-payment-notify'
import { emailDate } from './place-payment-email'
import { receiptEmail } from './place-receipt-email'
import { reportError } from './report'

/**
 * Staff email a payment receipt to the business owner (the only use of a
 * receipt). One action for every case: the file is uploaded as the payment is
 * recorded, or added later, or the one already stored is sent again.
 *
 * - Staff and admin; the payment must be a live downpayment or rest line.
 * - A payment that was undone refuses, and its receipts are marked voided
 *   (voidReceiptsOfEntry, called by the undo).
 * - With a file: it is stored (private collection) and emailed; the bytes come
 *   from the request, so nothing is read back.
 * - Without a file: the newest receipt of that payment is read back from
 *   storage (`loadStored`) and sent again.
 * - A separate email, not an attachment on the stage email: the owner may
 *   need the receipt after the stage email's step has passed.
 */

export interface ReceiptFile {
  data: Buffer
  name: string
  mimetype: string
  size: number
}

export type ReceiptOutcome =
  | { ok: true; receiptId: number | string; again: boolean }
  | {
      ok: false
      status: 400 | 403 | 409 | 500
      code: 'not-staff' | 'bad-input' | 'wrong-state' | 'error'
      message: string
    }

const refuse = (
  status: 400 | 403 | 409 | 500,
  code: 'not-staff' | 'bad-input' | 'wrong-state' | 'error',
  message: string,
): ReceiptOutcome => ({ ok: false, status, code, message })

interface StoredReceipt {
  id: number | string
  filename?: string | null
  mimeType?: string | null
  voided?: boolean | null
}

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
}

export async function sendPaymentReceipt(args: {
  payload: Payload
  user: unknown
  businessId: unknown
  entryId: unknown
  file?: ReceiptFile | null
  /** Reads a stored receipt's bytes (the endpoint fetches it with the staff's own session). */
  loadStored?: (doc: { filename: string }) => Promise<Buffer | null>
  now?: Date
}): Promise<ReceiptOutcome> {
  const { payload } = args
  if (!isStaffUser(args.user)) return refuse(403, 'not-staff', 'Staff only.')
  const businessId = Number(args.businessId)
  if (!Number.isInteger(businessId) || businessId <= 0) {
    return refuse(400, 'bad-input', 'Choose a business first.')
  }
  if (typeof args.entryId !== 'string' || !args.entryId || args.entryId.length > 64) {
    return refuse(400, 'bad-input', 'Choose the payment the receipt is for.')
  }
  const entryId = args.entryId
  const by = (args.user as { id?: number | string }).id ?? null
  const now = args.now ?? new Date()

  const file = args.file ?? null
  if (file) {
    if (!PAYMENT_RECEIPT_MIME_TYPES.includes(file.mimetype)) {
      return refuse(400, 'bad-input', 'The receipt must be a PDF or a photo (JPEG, PNG or WebP).')
    }
    if (file.size <= 0 || file.data.length <= 0) {
      return refuse(400, 'bad-input', 'The receipt file is empty.')
    }
    if (file.size > PAYMENT_RECEIPT_MAX_BYTES) {
      return refuse(
        400,
        'bad-input',
        `The receipt is too big: up to ${Math.round(PAYMENT_RECEIPT_MAX_BYTES / (1024 * 1024))} MB.`,
      )
    }
  }

  const business = (await payload
    .findByID({ collection: 'businesses', id: businessId, depth: 0, overrideAccess: true })
    .catch(() => null)) as NotifyBusiness | null
  const sub = business?.submission
  if (!business || !sub) return refuse(409, 'wrong-state', 'This business was not found.')
  const entry = (sub.payments ?? []).find((e) => e.id === entryId)
  if (!entry || (entry.type !== 'downpayment' && entry.type !== 'balance')) {
    return refuse(409, 'wrong-state', 'A receipt can only go with a downpayment or the rest.')
  }
  if (entry.voided === true) {
    return refuse(409, 'wrong-state', 'This payment was undone, so its receipt cannot be sent.')
  }
  const to = sub.ownerEmail
  if (!to) return refuse(409, 'wrong-state', 'This submission has no owner email to send to.')

  // The file to send: the one just uploaded, or the newest stored one.
  let content: Buffer
  let mimetype: string
  let receipt: StoredReceipt
  let again = false
  if (file) {
    content = file.data
    mimetype = file.mimetype
    try {
      receipt = (await payload.create({
        collection: 'place-payment-receipts',
        data: { business: businessId, entryId, entryType: entry.type, voided: false } as never,
        file: { data: file.data, mimetype: file.mimetype, name: file.name, size: file.size },
        depth: 0,
        overrideAccess: true,
      })) as unknown as StoredReceipt
    } catch (error) {
      await reportError(error, {
        source: 'place-payment-receipt.store',
        level: 'warning',
        extra: { listingId: businessId },
      }).catch(() => {})
      return refuse(500, 'error', 'The receipt could not be saved. Try again.')
    }
  } else {
    const found = await payload.find({
      collection: 'place-payment-receipts',
      where: {
        and: [
          { business: { equals: businessId } },
          { entryId: { equals: entryId } },
          { voided: { not_equals: true } },
        ],
      },
      sort: '-createdAt',
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const stored = found.docs[0] as unknown as StoredReceipt | undefined
    if (!stored?.filename) {
      return refuse(409, 'wrong-state', 'No receipt was uploaded for this payment yet.')
    }
    const bytes = await args.loadStored?.({ filename: stored.filename }).catch(() => null)
    if (!bytes) {
      return refuse(500, 'error', 'The stored receipt could not be read. Upload it again.')
    }
    content = bytes
    mimetype = stored.mimeType || 'application/octet-stream'
    receipt = stored
    again = true
  }

  const ownerName = String(sub.ownerName ?? '')
  const currency = typeof entry.currency === 'string' && entry.currency ? entry.currency : 'USD'
  const locale = emailLocaleFor(undefined, ownerName)
  const email = receiptEmail({
    locale,
    ownerName,
    businessName: String(business.name ?? ''),
    reference: String(sub.reference ?? ''),
    entryType: entry.type,
    amount: entry.amount,
    currency,
    receivedOn: emailDate(entry.recordedAt, locale),
    website: sub.plan === 'website',
    origin: siteOrigin(),
  })
  const reference = String(sub.reference ?? 'payment').replace(/[^A-Za-z0-9-]/g, '')
  const attachmentName = `receipt-${reference || 'payment'}-${entry.type}.${EXTENSIONS[mimetype] ?? 'bin'}`

  try {
    await payload.sendEmail({
      to,
      subject: email.subject,
      html: email.html,
      text: email.text,
      attachments: [{ filename: attachmentName, content, contentType: mimetype }],
    } as never)
  } catch (error) {
    await reportError(error, {
      source: 'place-payment-receipt.email',
      level: 'warning',
      extra: { listingId: businessId },
    }).catch(() => {})
    return refuse(
      500,
      'error',
      file
        ? 'The receipt was saved but the email could not be sent. Use "Send receipt again".'
        : 'The email could not be sent. Try again, or check Errors in the admin.',
    )
  }

  // Bookkeeping after the email: a failure here never undoes a sent email.
  try {
    await payload.update({
      collection: 'place-payment-receipts',
      id: receipt.id,
      data: { sentAt: now.toISOString(), sentBy: by } as never,
      depth: 0,
      overrideAccess: true,
    })
    const label = entry.type === 'balance' ? 'the rest' : 'the downpayment'
    await payload.update({
      collection: 'businesses',
      id: businessId,
      data: { submission: {} } as never,
      depth: 0,
      overrideAccess: true,
      context: {
        skipAutoTranslate: true,
        skipQrGeneration: true,
        [ENGINE_HISTORY_KEY]: {
          entries: [
            {
              step: 'email_resent',
              note: `Receipt for ${label} emailed${again ? ' again' : ''}`,
            },
          ],
          by,
        },
      },
    })
  } catch (error) {
    await reportError(error, {
      source: 'place-payment-receipt.record',
      level: 'warning',
      extra: { listingId: businessId },
    }).catch(() => {})
  }
  return { ok: true, receiptId: receipt.id, again }
}

/**
 * Marks every receipt of a payment voided (its payment was undone). Kept, never
 * sent again. Best effort: the send action also refuses a voided payment.
 */
export async function voidReceiptsOfEntry(
  payload: Payload,
  businessId: number,
  entryId: string,
  now: Date,
): Promise<void> {
  try {
    await payload.update({
      collection: 'place-payment-receipts',
      where: {
        and: [{ business: { equals: businessId } }, { entryId: { equals: entryId } }],
      },
      data: { voided: true, voidedAt: now.toISOString() } as never,
      depth: 0,
      overrideAccess: true,
    })
  } catch (error) {
    await reportError(error, {
      source: 'place-payment-receipt.void',
      level: 'warning',
      extra: { listingId: businessId },
    }).catch(() => {})
  }
}
