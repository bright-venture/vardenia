import type { Payload } from 'payload'
import { isStaffUser } from '../access/index'
import {
  PAYMENT_RECEIPT_MAX_BYTES,
  PAYMENT_RECEIPT_MIME_TYPES,
} from '../collections/PlacePaymentReceipts'
import type { PaymentEntry } from './place-payment-rules'
import { reportError } from './report'

/**
 * Payment receipts of the business form. Staff upload one with a payment, and
 * it goes to the owner as an attachment of the SAME email that tells them the
 * payment arrived: "downpayment received" (E2) for the downpayment, "payment
 * received, fully paid" (E10) for the rest. There is no email of its own.
 *
 * - With the payment: the file comes in the same request as the money line
 *   (submissions/payment-endpoints), is stored after the payment committed
 *   (storePaymentReceipt) and attached to that email by lib/place-payment-notify.
 * - Added later (addPaymentReceipt): stored only. It goes out when staff send
 *   that step's email again ("Resend email"), which attaches the newest receipt.
 * - A payment that is undone marks its receipts voided (voidReceiptsOfEntry);
 *   a voided receipt is never attached.
 * - A rest payment that does not complete the price sends no email (E10 is
 *   only for "fully paid"), so its receipt is stored and waits.
 */

export interface ReceiptFile {
  data: Buffer
  name: string
  mimetype: string
  size: number
}

/** A receipt ready to attach: the bytes, the type, and which stored receipt it is. */
export interface ReceiptAttachment {
  content: Buffer
  contentType: string
  receiptId: number | string
}

export type ReceiptKind = 'downpayment' | 'balance'

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
}

/** The name the owner sees on the attachment. */
export const attachmentName = (reference: string, kind: ReceiptKind, contentType: string) =>
  `receipt-${reference.replace(/[^A-Za-z0-9-]/g, '') || 'payment'}-${kind}.${EXTENSIONS[contentType] ?? 'bin'}`

/** A plain sentence when the file cannot be used, else null. */
export function receiptFileProblem(file: ReceiptFile): string | null {
  if (!PAYMENT_RECEIPT_MIME_TYPES.includes(file.mimetype)) {
    return 'The receipt must be a PDF or a photo (JPEG, PNG or WebP).'
  }
  if (file.size <= 0 || file.data.length <= 0) return 'The receipt file is empty.'
  if (file.size > PAYMENT_RECEIPT_MAX_BYTES) {
    return `The receipt is too big: up to ${Math.round(PAYMENT_RECEIPT_MAX_BYTES / (1024 * 1024))} MB.`
  }
  return null
}

/** Stores a receipt for one money line. Null (and reported) when it could not be saved. */
export async function storePaymentReceipt(args: {
  payload: Payload
  businessId: number
  entryId: string
  kind: ReceiptKind
  file: ReceiptFile
}): Promise<ReceiptAttachment | null> {
  try {
    const doc = (await args.payload.create({
      collection: 'place-payment-receipts',
      data: {
        business: args.businessId,
        entryId: args.entryId,
        entryType: args.kind,
        voided: false,
      } as never,
      file: {
        data: args.file.data,
        mimetype: args.file.mimetype,
        name: args.file.name,
        size: args.file.size,
      },
      depth: 0,
      overrideAccess: true,
    })) as unknown as { id: number | string }
    return { content: args.file.data, contentType: args.file.mimetype, receiptId: doc.id }
  } catch (error) {
    await reportError(error, {
      source: 'place-payment-receipt.store',
      level: 'warning',
      extra: { listingId: args.businessId },
    }).catch(() => {})
    return null
  }
}

/**
 * The newest live receipt of the live money line of a kind, read back from
 * storage (for sending a step's email again). Null when there is none.
 */
export async function loadReceiptAttachment(args: {
  payload: Payload
  businessId: number
  kind: ReceiptKind
  entries: readonly PaymentEntry[]
  loadStored?: (doc: { filename: string }) => Promise<Buffer | null>
}): Promise<ReceiptAttachment | null> {
  try {
    const entry = [...args.entries]
      .reverse()
      .find((e) => e.type === args.kind && e.voided !== true && e.id)
    if (!entry?.id || !args.loadStored) return null
    const found = await args.payload.find({
      collection: 'place-payment-receipts',
      where: {
        and: [
          { business: { equals: args.businessId } },
          { entryId: { equals: entry.id } },
          { voided: { not_equals: true } },
        ],
      },
      sort: '-createdAt',
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const doc = found.docs[0] as unknown as
      { id: number | string; filename?: string | null; mimeType?: string | null } | undefined
    if (!doc?.filename) return null
    const content = await args.loadStored({ filename: doc.filename })
    if (!content) return null
    return { content, contentType: doc.mimeType || 'application/octet-stream', receiptId: doc.id }
  } catch (error) {
    await reportError(error, {
      source: 'place-payment-receipt.load',
      level: 'warning',
      extra: { listingId: args.businessId },
    }).catch(() => {})
    return null
  }
}

/** Notes that the receipt went out with the email. Never throws. */
export async function markReceiptSent(
  payload: Payload,
  receiptId: number | string,
  by: unknown,
  now: Date,
): Promise<void> {
  try {
    await payload.update({
      collection: 'place-payment-receipts',
      id: receiptId,
      data: { sentAt: now.toISOString(), ...(by ? { sentBy: by } : {}) } as never,
      depth: 0,
      overrideAccess: true,
    })
  } catch (error) {
    await reportError(error, { source: 'place-payment-receipt.sent', level: 'warning' }).catch(
      () => {},
    )
  }
}

export type AddReceiptOutcome =
  | { ok: true; receiptId: number | string }
  | {
      ok: false
      status: 400 | 403 | 409 | 500
      code: 'not-staff' | 'bad-input' | 'wrong-state' | 'error'
      message: string
    }

/**
 * Adds a receipt to a payment already recorded (staff and admin). Only stores
 * it: it goes to the owner with that step's email when staff send it again.
 */
export async function addPaymentReceipt(args: {
  payload: Payload
  user: unknown
  businessId: unknown
  entryId: unknown
  file: ReceiptFile | null
}): Promise<AddReceiptOutcome> {
  const no = (
    status: 400 | 403 | 409 | 500,
    code: 'not-staff' | 'bad-input' | 'wrong-state' | 'error',
    message: string,
  ): AddReceiptOutcome => ({ ok: false, status, code, message })
  if (!isStaffUser(args.user)) return no(403, 'not-staff', 'Staff only.')
  const businessId = Number(args.businessId)
  if (!Number.isInteger(businessId) || businessId <= 0) {
    return no(400, 'bad-input', 'Choose a business first.')
  }
  if (typeof args.entryId !== 'string' || !args.entryId || args.entryId.length > 64) {
    return no(400, 'bad-input', 'Choose the payment the receipt is for.')
  }
  if (!args.file) return no(400, 'bad-input', 'Choose a receipt file.')
  const problem = receiptFileProblem(args.file)
  if (problem) return no(400, 'bad-input', problem)

  const business = (await args.payload
    .findByID({ collection: 'businesses', id: businessId, depth: 0, overrideAccess: true })
    .catch(() => null)) as { submission?: { payments?: PaymentEntry[] | null } | null } | null
  const entry = (business?.submission?.payments ?? []).find((e) => e.id === args.entryId)
  if (!entry || (entry.type !== 'downpayment' && entry.type !== 'balance')) {
    return no(409, 'wrong-state', 'A receipt can only go with a downpayment or the rest.')
  }
  if (entry.voided === true) {
    return no(409, 'wrong-state', 'This payment was undone, so it cannot have a receipt.')
  }
  const stored = await storePaymentReceipt({
    payload: args.payload,
    businessId,
    entryId: args.entryId,
    kind: entry.type,
    file: args.file,
  })
  if (!stored) return no(500, 'error', 'The receipt could not be saved. Try again.')
  return { ok: true, receiptId: stored.receiptId }
}

/**
 * Marks every receipt of a payment voided (its payment was undone). Kept, never
 * attached again. Best effort: nothing attaches a receipt of an undone line.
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
