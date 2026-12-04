import { randomBytes } from 'node:crypto'
import type { Payload, PayloadRequest } from 'payload'

import { isStaffUser } from '../access/index'
import {
  ENGINE_HISTORY_KEY,
  PHOTO_STEP_STATUSES,
  type EngineHistory,
} from '../hooks/recordSubmissionHistory'
import { siteOrigin } from './auth-email'
import { runInTransaction } from './branches'
import { oneLine } from './email-content'
import { magazineGreeting, renderMagazineEmail, type MagazineEmailLocale } from './magazine-email'
import { advisoryLock, placeSubmissionLockKey } from './partner-lock'
import { photoLinkAction, photoLinkParagraphs } from './place-payment-email'
import { emailLocaleFor } from './place-payment-notify'
import { hashSessionToken } from './place-submission'
import { placeUploadUrl } from './place-upload-url'
import { reportError } from './report'

/**
 * "I'll add photos later" (4 December 2026).
 *
 * An owner without a logo or a main photo at hand can send the Magazine
 * Places form without them. The listing is then made with what it has, and
 * the owner is emailed a link to the same phone upload page, which works for
 * PHOTO_LINK_DAYS days with no idle time-out (a place-upload-sessions row with
 * purpose 'later'). Past that, staff send a new link (Resend photo link on the
 * submission page, which ends the old one), or call the owner, receive the
 * photos and upload them on the listing themselves.
 *
 * Payment does not wait for the photos. Publishing does: a listing without
 * both photos cannot be published (hooks/linkPartnerOnPublish
 * refusePublishingUnfinished), so a missing photo never reaches the website or
 * the printed magazine.
 */

export const PHOTO_LINK_DAYS = 14

/** The states of a sent form in which photos can still be added through the link. */
export const PHOTO_LATER_STATUSES: ReadonlySet<string> = PHOTO_STEP_STATUSES

const idOf = (value: unknown): number | null => {
  if (typeof value === 'number') return value
  const id = (value as { id?: unknown } | null)?.id
  return typeof id === 'number' ? id : null
}

/** Whether a listing still lacks its logo or its main photo. */
export const photosMissing = (business: { logo?: unknown; heroImage?: unknown }) =>
  idOf(business.logo) === null || idOf(business.heroImage) === null

export interface PhotoLink {
  url: string
  expiresAt: string
}

interface LinkBusiness {
  name?: unknown
  logo?: unknown
  heroImage?: unknown
  submission?: {
    status?: string
    reference?: string
    ownerName?: string
    ownerEmail?: string
  }
}

/**
 * Opens a new photo link for a listing and ends any earlier one (only the
 * newest link works). The token is returned once, inside the URL: only its
 * SHA-256 is stored. A photo already on the listing counts as received, so
 * the link asks only for what is missing.
 *
 * Inside the caller's transaction when `req` is given.
 */
export async function openPhotoLink(args: {
  payload: Payload
  businessId: number
  business: { logo?: unknown; heroImage?: unknown }
  locale?: string
  req?: PayloadRequest
  now?: Date
}): Promise<PhotoLink> {
  const { payload, businessId, business, req } = args
  const now = args.now ?? new Date()
  const stamp = now.toISOString()
  const open = await payload.find({
    collection: 'place-upload-sessions',
    where: {
      and: [
        { business: { equals: businessId } },
        { purpose: { equals: 'later' } },
        { closedAt: { exists: false } },
      ],
    },
    limit: 0,
    pagination: false,
    depth: 0,
    ...(req ? { req } : {}),
    overrideAccess: true,
  })
  for (const old of open.docs as unknown as Array<{ id: number }>) {
    await payload.update({
      collection: 'place-upload-sessions',
      id: old.id,
      data: { closedAt: stamp },
      depth: 0,
      ...(req ? { req } : {}),
      overrideAccess: true,
    })
  }

  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now.getTime() + PHOTO_LINK_DAYS * 86_400_000).toISOString()
  await payload.create({
    collection: 'place-upload-sessions',
    data: {
      tokenHash: hashSessionToken(token),
      purpose: 'later',
      business: businessId,
      expiresAt,
      logoReceived: idOf(business.logo) !== null,
      heroReceived: idOf(business.heroImage) !== null,
      mediaIds: [],
    } as never,
    depth: 0,
    ...(req ? { req } : {}),
    overrideAccess: true,
  })
  return {
    url: placeUploadUrl(siteOrigin(), token, args.locale === 'ar' ? 'ar' : 'en', { later: true }),
    expiresAt,
  }
}

export interface PhotoLinkEmailFacts {
  locale: MagazineEmailLocale
  ownerName: string
  businessName: string
  reference: string
  url: string
  expiresAt: string
  origin: string
}

/** The email staff resend: the link, what it is for, and what happens after. */
export function photoLinkEmail(f: PhotoLinkEmailFacts) {
  const ar = f.locale === 'ar'
  const content = renderMagazineEmail({
    locale: f.locale,
    origin: f.origin,
    heading: ar ? 'أضف صورك' : 'Add your photos',
    intro: [
      magazineGreeting(f.ownerName, f.locale),
      ar
        ? `لا نزال بحاجة إلى شعار ${f.businessName} وصورته الرئيسية لإدراجه في المجلة.`
        : `We still need the logo and main photo of ${f.businessName} for its magazine listing.`,
    ],
    paragraphs: photoLinkParagraphs(f),
    action: photoLinkAction(f),
    details: {
      heading: ar ? 'التفاصيل' : 'Details',
      rows: [[ar ? 'المرجع' : 'Reference', f.reference]],
    },
  })
  return {
    ...content,
    subject: oneLine(ar ? `أضف صور ${f.businessName}` : `Add the photos for ${f.businessName}`),
  }
}

export type ResendPhotoLinkOutcome =
  | { ok: true; expiresAt: string }
  | {
      ok: false
      status: 400 | 403 | 409 | 500
      code: 'not-staff' | 'bad-input' | 'wrong-state' | 'error'
      message: string
    }

/**
 * Resend photo link (staff): a new link for PHOTO_LINK_DAYS, emailed to the
 * owner; the earlier one stops working. Only while the form is sent and not
 * closed, and only while a photo is still missing. Adds a history line.
 */
export async function resendPhotoLink(args: {
  payload: Payload
  user: unknown
  businessId: unknown
  now?: Date
}): Promise<ResendPhotoLinkOutcome> {
  const { payload } = args
  if (!isStaffUser(args.user)) {
    return { ok: false, status: 403, code: 'not-staff', message: 'Staff only.' }
  }
  const businessId = Number(args.businessId)
  if (!Number.isInteger(businessId) || businessId <= 0) {
    return { ok: false, status: 400, code: 'bad-input', message: 'Choose a business first.' }
  }
  const now = args.now ?? new Date()
  const by = idOf(args.user)

  try {
    const done = await runInTransaction(payload, async (req) => {
      await advisoryLock(req as PayloadRequest, placeSubmissionLockKey(businessId))
      const business = (await payload
        .findByID({ collection: 'businesses', id: businessId, depth: 0, req, overrideAccess: true })
        .catch(() => null)) as LinkBusiness | null
      const submission = business?.submission
      if (!business || !submission?.status || !PHOTO_LATER_STATUSES.has(submission.status)) {
        return {
          kind: 'refused' as const,
          message: 'A photo link can only be sent for a form that is sent and still open.',
        }
      }
      if (!photosMissing(business)) {
        return { kind: 'refused' as const, message: 'This listing already has both photos.' }
      }
      const to = String(submission.ownerEmail ?? '').trim()
      if (!to) {
        return {
          kind: 'refused' as const,
          message: 'This submission has no owner email to send to.',
        }
      }
      const ownerName = String(submission.ownerName ?? '')
      const locale = emailLocaleFor(undefined, ownerName)
      const link = await openPhotoLink({
        payload,
        businessId,
        business,
        locale,
        req: req as PayloadRequest,
        now,
      })
      const email = photoLinkEmail({
        locale,
        ownerName,
        businessName: String(business.name ?? ''),
        reference: String(submission.reference ?? ''),
        url: link.url,
        expiresAt: link.expiresAt,
        origin: siteOrigin(),
      })
      // Sent inside the transaction: if it fails, the new link is rolled back
      // and the old one still works.
      await payload.sendEmail({ to, subject: email.subject, html: email.html, text: email.text })
      const history: EngineHistory = {
        entries: [{ step: 'photo_link_sent', note: `Works for ${PHOTO_LINK_DAYS} days` }],
        by,
      }
      await payload.update({
        collection: 'businesses',
        id: businessId,
        data: { submission: {} } as never,
        depth: 0,
        req,
        overrideAccess: true,
        context: { skipAutoTranslate: true, skipQrGeneration: true, [ENGINE_HISTORY_KEY]: history },
      })
      return { kind: 'ok' as const, expiresAt: link.expiresAt }
    })
    if (done.kind === 'refused') {
      return { ok: false, status: 409, code: 'wrong-state', message: done.message }
    }
    return { ok: true, expiresAt: done.expiresAt }
  } catch (error) {
    await reportError(error, { source: 'place-photo-later.resend', extra: { businessId } })
    return {
      ok: false,
      status: 500,
      code: 'error',
      message: 'The link could not be sent. Try again, or check Errors in the admin.',
    }
  }
}
