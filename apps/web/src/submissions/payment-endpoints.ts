import type { Endpoint, PayloadRequest } from 'payload'
import {
  acceptSubmission,
  changePlaces,
  extendDeadline,
  recordBalance,
  recordDownpayment,
  recordRefundSent,
  removePlace,
  rejectUnpaid,
  undoMoneyEntry,
  waiveDownpayment,
  type Actor,
  type PaymentOutcome,
} from '../lib/place-payments'
import { resendPaymentEmail } from '../lib/place-payment-notify'
import { resendPhotoLink } from '../lib/place-photo-later'
import { addPaymentReceipt, type ReceiptFile } from '../lib/place-payment-receipt'
import { json, readActionBody } from './action-body'

/**
 * The staff actions of the two-stage payment (spec v4), one POST each, for the
 * "Payment and review" panel of a listing (Task 11). Same pattern as
 * reject-endpoint: the body is a strict JSON allow-list, and the role (staff,
 * or admin for the admin-only ones) is checked on the server by
 * lib/place-payments against the signed-in account before anything is read.
 *
 * Every answer is { ok: true, status, stage, received, stillToPay } or
 * { error, code } with 400, 403, 404, 409 or 500. Money times (whishAt) are
 * ISO 8601 with a zone (Z or +02:00); amounts are dollars, two decimals at most.
 *
 * Reject: not accepted stays at /api/reject-submission (reject-endpoint.ts).
 *
 * /resend-payment-email (staff and admin) sends the email of the step the
 * form is in again (E1, E2, E3, E3paid, E10, E8, E5, E6, E7 or R, the plain
 * rejection; lib/payment-resend). It changes no status; the history says who
 * resent which email. Answers { ok: true } or { error, code }.
 */

const MONEY = ['businessId', 'amount', 'senderNumber', 'whishAt', 'method', 'note'] as const
const REASON = ['businessId', 'reason'] as const

type Run = (args: {
  payload: PayloadRequest['payload']
  actor: Actor
  body: Record<string, unknown>
  receipt: ReceiptFile | null
}) => Promise<PaymentOutcome>

/**
 * A money line may come as multipart/form-data with the same fields plus an
 * optional `file`: the receipt, attached to the email the payment sends. The
 * fields are read as text and checked against the same allow-list.
 */
async function readMoneyForm(
  req: PayloadRequest,
  allowed: readonly string[],
): Promise<{ response: Response } | { body: Record<string, unknown>; file: ReceiptFile | null }> {
  let form: FormData
  try {
    form = await req.formData!()
  } catch {
    return { response: json({ error: 'The upload could not be read.', code: 'bad-input' }, 400) }
  }
  const unknown = [...form.keys()].filter((key) => key !== 'file' && !allowed.includes(key))
  if (unknown.length > 0) {
    return { response: json({ error: `Unexpected field: ${unknown[0]}.`, code: 'bad-input' }, 400) }
  }
  const body: Record<string, unknown> = {}
  for (const key of allowed) {
    const value = form.get(key)
    if (typeof value === 'string') body[key] = value
  }
  const upload = form.get('file')
  if (upload !== null && typeof upload === 'string') {
    return { response: json({ error: 'Choose a receipt file.', code: 'bad-input' }, 400) }
  }
  const file: ReceiptFile | null =
    upload && upload.size > 0
      ? {
          data: Buffer.from(await upload.arrayBuffer()),
          name: upload.name || 'receipt',
          mimetype: upload.type,
          size: upload.size,
        }
      : null
  return { body, file }
}

const isMultipart = (req: PayloadRequest) =>
  (req.headers?.get?.('content-type') ?? '').includes('multipart/form-data')

const action = (
  path: string,
  allowed: readonly string[],
  run: Run,
  options: { receipt?: boolean } = {},
): Endpoint => ({
  path,
  method: 'post',
  handler: async (req) => {
    let body: Record<string, unknown>
    let file: ReceiptFile | null = null
    if (options.receipt && isMultipart(req)) {
      const form = await readMoneyForm(req, allowed)
      if ('response' in form) return form.response
      body = form.body
      file = form.file
    } else {
      const read = await readActionBody(req, allowed)
      if (!read.ok) return read.response
      body = read.body
    }
    const outcome = await run({
      payload: req.payload,
      actor: { user: req.user },
      body,
      receipt: file,
    })
    if (!outcome.ok) return json({ error: outcome.message, code: outcome.code }, outcome.status)
    const { status, stage, received, stillToPay } = outcome
    return json({ ok: true, status, stage, received, stillToPay })
  },
})

const money = (body: Record<string, unknown>) => ({
  businessId: body.businessId,
  amount: body.amount,
  senderNumber: body.senderNumber,
  whishAt: body.whishAt,
  method: body.method,
  note: body.note,
})

export const paymentEndpoints: Endpoint[] = [
  action(
    '/downpayment-received',
    MONEY,
    ({ payload, actor, body, receipt }) =>
      recordDownpayment({ payload, actor, ...money(body), receipt }),
    { receipt: true },
  ),
  action('/accept-submission', ['businessId'], ({ payload, actor, body }) =>
    acceptSubmission({ payload, actor, businessId: body.businessId }),
  ),
  action('/refund-sent', MONEY, ({ payload, actor, body }) =>
    recordRefundSent({ payload, actor, ...money(body) }),
  ),
  action(
    '/balance-received',
    MONEY,
    ({ payload, actor, body, receipt }) =>
      recordBalance({ payload, actor, ...money(body), receipt }),
    { receipt: true },
  ),
  action('/reject-unpaid', REASON, ({ payload, actor, body }) =>
    rejectUnpaid({ payload, actor, businessId: body.businessId, reason: body.reason }),
  ),
  action('/waive-downpayment', REASON, ({ payload, actor, body }) =>
    waiveDownpayment({ payload, actor, businessId: body.businessId, reason: body.reason }),
  ),
  action('/undo-money-entry', ['businessId', 'entryId', 'reason'], ({ payload, actor, body }) =>
    undoMoneyEntry({
      payload,
      actor,
      businessId: body.businessId,
      entryId: body.entryId,
      reason: body.reason,
    }),
  ),
  action(
    '/extend-deadline',
    ['businessId', 'which', 'days', 'reason'],
    ({ payload, actor, body }) =>
      extendDeadline({
        payload,
        actor,
        businessId: body.businessId,
        which: body.which,
        days: body.days,
        reason: body.reason,
      }),
  ),
  // One magazine place off a form of several, before acceptance (1 December 2026).
  action('/remove-place', ['businessId', 'placeId', 'reason'], ({ payload, actor, body }) =>
    removePlace({
      payload,
      actor,
      businessId: body.businessId,
      placeId: body.placeId,
      reason: body.reason,
    }),
  ),
  // Move, add, replace or remove places before the listing is published, saved
  // or refused as a whole (2 December 2026).
  action(
    '/change-places',
    ['businessId', 'places', 'baseIds', 'reason', 'sendEmail'],
    ({ payload, actor, body }) =>
      changePlaces({
        payload,
        actor,
        businessId: body.businessId,
        places: body.places,
        baseIds: body.baseIds,
        reason: body.reason,
        sendEmail: body.sendEmail,
      }),
  ),
]

/** Resend the email of the form's step (staff and admin). Body: { businessId, event }. */
export const resendPaymentEmailEndpoint: Endpoint = {
  path: '/resend-payment-email',
  method: 'post',
  handler: async (req) => {
    const read = await readActionBody(req, ['businessId', 'event'])
    if (!read.ok) return read.response
    const outcome = await resendPaymentEmail({
      payload: req.payload,
      user: req.user,
      businessId: read.body.businessId,
      event: read.body.event,
      // The step's email goes again with its receipt: read through Payload's
      // own file route with the staff member's own session, so its access
      // rule still applies.
      loadStored: storedReceiptLoader(req),
    })
    if (!outcome.ok) return json({ error: outcome.message, code: outcome.code }, outcome.status)
    return json({ ok: true })
  },
}

/**
 * Resend photo link (staff and admin), "I'll add photos later" (4 December
 * 2026): a new link for PHOTO_LINK_DAYS days, emailed to the owner; the
 * earlier one stops working (lib/place-photo-later). Body: { businessId }.
 * Answers { ok: true, expiresAt } or { error, code }.
 */
export const resendPhotoLinkEndpoint: Endpoint = {
  path: '/resend-photo-link',
  method: 'post',
  handler: async (req) => {
    const read = await readActionBody(req, ['businessId'])
    if (!read.ok) return read.response
    const outcome = await resendPhotoLink({
      payload: req.payload,
      user: req.user,
      businessId: read.body.businessId,
    })
    if (!outcome.ok) return json({ error: outcome.message, code: outcome.code }, outcome.status)
    return json({ ok: true, expiresAt: outcome.expiresAt })
  },
}

/** Reads a stored receipt through Payload's file route, as the signed-in staff member. */
function storedReceiptLoader(req: PayloadRequest) {
  const origin = new URL(req.url ?? 'http://localhost').origin
  const cookie = req.headers?.get?.('cookie') ?? ''
  return async ({ filename }: { filename: string }): Promise<Buffer | null> => {
    const res = await fetch(
      `${origin}/api/place-payment-receipts/file/${encodeURIComponent(filename)}`,
      { headers: { cookie } },
    ).catch(() => null)
    return res?.ok ? Buffer.from(await res.arrayBuffer()) : null
  }
}

/**
 * Add a receipt to a payment already recorded (staff and admin). multipart
 * { businessId, entryId, file }. It is only stored: it goes to the owner with
 * that step's email, when staff send that email again (/resend-payment-email).
 * Answers { ok: true } or { error, code }.
 */
export const addPaymentReceiptEndpoint: Endpoint = {
  path: '/add-payment-receipt',
  method: 'post',
  handler: async (req) => {
    if (!isMultipart(req)) {
      return json({ error: 'Send the receipt as an upload.', code: 'bad-input' }, 400)
    }
    const form = await readMoneyForm(req, ['businessId', 'entryId'])
    if ('response' in form) return form.response
    const outcome = await addPaymentReceipt({
      payload: req.payload,
      user: req.user,
      businessId: form.body.businessId,
      entryId: form.body.entryId,
      file: form.file,
    })
    if (!outcome.ok) return json({ error: outcome.message, code: outcome.code }, outcome.status)
    return json({ ok: true })
  },
}
