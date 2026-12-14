import type { CollectionAfterChangeHook } from 'payload'
import { getTranslations } from 'next-intl/server'
import { LOCALES, type Locale } from '@vardenia/i18n'
import { reportError } from '../lib/report'
import { renderSimpleEmail } from '../lib/magazine-email'
import {
  isWeddingRequest,
  roleMessageKey,
  teamRoleAsk,
  teamRoleLabel,
} from '../lib/staff-request-roles'

/**
 * Emails when an Event Staff request changes status (10 December 2026,
 * docs/EVENT-STAFF-PRD.md D1 and D2).
 *
 *  - The team sets Confirmed or Declined: the guest is told, in the language
 *    they asked in. Before this they saw it only if they opened their account.
 *  - The guest cancels from their account: the team is told, like a new
 *    request (hooks/notifyTeamOfStaffRequest), so nobody keeps arranging staff
 *    for an event that is off.
 *
 * Only a real change of status sends anything: saving notes, or saving the
 * same status again, sends nothing. Never fails the save: a lost email is
 * recoverable from the admin list, a lost status change is not. A failed send
 * is reported.
 */

type Doc = Record<string, unknown>

const GUEST_STATUSES = new Set(['confirmed', 'declined'])

const localeOf = (value: unknown): Locale =>
  (LOCALES as readonly string[]).includes(String(value)) ? (value as Locale) : 'en'

export const notifyStaffRequestChange: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  operation,
  req,
}) => {
  if (operation !== 'update') return doc
  const before = (previousDoc as Doc | undefined)?.status
  const after = (doc as Doc).status
  if (before === after) return doc

  try {
    if (GUEST_STATUSES.has(String(after))) await tellGuest(doc as Doc, req)
    else if (after === 'cancelled') await tellTeam(doc as Doc, req)
  } catch (error) {
    await reportError(error, {
      source: 'staff-request.status-email',
      extra: { reference: (doc as Doc).reference, status: after },
    })
  }
  return doc
}

async function tellGuest(doc: Doc, req: Parameters<CollectionAfterChangeHook>[0]['req']) {
  const email = String(doc.email ?? '')
  if (!email.includes('@')) return
  const locale = localeOf(doc.locale)
  const t = await getTranslations({ locale, namespace: 'eventStaff' })
  const role = t(roleMessageKey(doc.role))
  const confirmed = doc.status === 'confirmed'
  // A wedding planner request has its own words (14 December 2026).
  const wedding = isWeddingRequest(doc.role)
  const subject = t(
    wedding
      ? confirmed
        ? 'weddingStatusSubjectConfirmed'
        : 'weddingStatusSubjectDeclined'
      : confirmed
        ? 'statusEmailSubjectConfirmed'
        : 'statusEmailSubjectDeclined',
    { role },
  )
  const body = t(
    wedding
      ? confirmed
        ? 'weddingStatusConfirmed'
        : 'weddingStatusDeclined'
      : confirmed
        ? 'statusEmailConfirmed'
        : 'statusEmailDeclined',
  )
  const name = String(doc.name ?? '').trim()
  const when = `${String(doc.eventDate ?? '')}${doc.startTime ? ` ${String(doc.startTime)}` : ''}`
  const rows: [string, string][] = [
    [t('reference'), String(doc.reference ?? '')],
    [t('date'), when],
    [t('venue'), String(doc.venue ?? '')],
  ]
  const { html } = renderSimpleEmail({
    locale,
    heading: subject,
    paragraphs: [...(name ? [`${name},`] : []), body],
    rows,
  })
  await req.payload.sendEmail({
    to: email,
    subject,
    html,
    text: [
      ...(name ? [`${name},`, ''] : []),
      body,
      '',
      ...rows.map(([label, value]) => `${label}: ${value}`),
      '',
      'Vardenia',
    ].join('\n'),
  })
}

async function tellTeam(doc: Doc, req: Parameters<CollectionAfterChangeHook>[0]['req']) {
  const team = await req.payload.find({
    collection: 'users',
    depth: 0,
    limit: 50,
    overrideAccess: true,
    where: { roles: { in: ['admin', 'staff'] } },
    select: { email: true },
  })
  const to = team.docs
    .map((user) => String((user as { email?: unknown }).email ?? ''))
    .filter((email) => email.includes('@'))
  if (to.length === 0) return

  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '')
  const link = site ? `${site}/admin/collections/staff-requests/${String(doc.id)}` : ''
  const role = teamRoleLabel(doc.role)
  const intro = `The guest cancelled their request for ${teamRoleAsk(doc.role)}. Stop arranging ${
    isWeddingRequest(doc.role) ? 'a planner' : 'staff'
  } for it.`
  const rows: [string, string][] = [
    ['Reference', String(doc.reference ?? '')],
    ['Name', String(doc.name ?? '')],
    ['Email', String(doc.email ?? '')],
    [
      'Date',
      `${String(doc.eventDate ?? '')}${doc.startTime ? ` at ${String(doc.startTime)}` : ''}`,
    ],
    ['Where', String(doc.venue ?? '')],
  ]
  const { html } = renderSimpleEmail({
    locale: 'en',
    heading: `${role} request ${String(doc.reference ?? '')} cancelled`,
    paragraphs: [intro],
    rows,
    ...(link ? { link: { href: link, label: 'Open it in the admin' } } : {}),
    internal: true,
  })
  await req.payload.sendEmail({
    to,
    subject: `[Vardenia] ${role} request ${String(doc.reference ?? '')} cancelled by the guest`,
    html,
    text: [
      intro,
      '',
      ...rows.map(([label, value]) => `${label}: ${value}`),
      ...(link ? ['', `Open it: ${link}`] : []),
    ].join('\n'),
  })
}
