import { headers as nextHeaders } from 'next/headers'
import { getPayload } from 'payload'
import { getTranslations } from 'next-intl/server'
import { generateBookingReference } from '@vardenia/core'
import { LOCALES, type Locale } from '@vardenia/i18n'
import config from '../../../payload.config'
import { CUSTOMER_COLLECTION } from '../../../access/index'
import { isCalendarDay } from '../../../lib/availability'
import { beirutDate } from '../../../lib/beirut'
import { RATE_LIMIT, withRateLimit } from '../../../lib/rate-limit'
import { reportError } from '../../../lib/report'
import { renderSimpleEmail } from '../../../lib/magazine-email'
import { EVENT_TYPES } from '../../../lib/staff-request-event-types'
import { guestRoleLabel, WEDDING_ROLE } from '../../../lib/staff-request-roles'
import { isStaffSelection, type StaffSelection } from '../../../lib/staff-selection'

/**
 * A guest asks the Vardenia team for hostesses, waiters or both (18 November
 * 2026; "both" since 14 December 2026),
 * or for a wedding planner from the Weddings page (14 December 2026): then the
 * event is a wedding, and the couple's names and the budget are asked too.
 *
 * The only way a staff request is made. Like a booking it needs a signed-in
 * customer with a verified address, and the name and email come from the
 * account, not the form. The team is emailed by the collection's own hook; the
 * guest gets a copy here, in their language. Neither email can undo the
 * request.
 */

export const dynamic = 'force-dynamic'

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : ''
const whole = (value: unknown, min: number, max: number) => {
  const n = Number(value)
  return Number.isInteger(n) && n >= min && n <= max ? n : null
}

export const POST = withRateLimit(
  async (request: Request) => {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!body) return json({ ok: false, message: 'Expected a JSON body.' }, 400)

    const payload = await getPayload({ config })
    const auth = await payload
      .auth({ headers: await nextHeaders() })
      .catch(() => ({ user: null }) as { user: null })
    const customer = auth.user
    if (!customer || customer.collection !== CUSTOMER_COLLECTION) {
      return json({ ok: false, code: 'signed-out' }, 401)
    }
    if (!customer._verified) return json({ ok: false, code: 'unverified' }, 403)

    const lang = text(body.locale, 5)
    const locale: Locale = (LOCALES as readonly string[]).includes(lang) ? (lang as Locale) : 'en'
    const t = await getTranslations({ locale, namespace: 'eventStaff' })

    // Event Staff sends hostesses, waiters or both; the Weddings page sends
    // the wedding planner role.
    const asked = body.role
    const wedding = asked === WEDDING_ROLE
    if (!wedding && !isStaffSelection(asked)) {
      return json({ ok: false, message: t('error') }, 400)
    }
    const role = wedding ? WEDDING_ROLE : (asked as StaffSelection)
    const eventType = wedding ? 'wedding' : text(body.eventType, 30)
    const brideName = wedding ? text(body.brideName, 100) : ''
    const groomName = wedding ? text(body.groomName, 100) : ''
    const budget = wedding ? text(body.budget, 60) : ''
    const guests = whole(body.guests, 1, 5000)
    const eventDate = text(body.eventDate, 10)
    const startTime = text(body.startTime, 5)
    const hours = body.hours === '' || body.hours == null ? null : whole(body.hours, 1, 24)
    const venue = text(body.venue, 200)
    // Required: the team arranges everything by phone (10 Dec 2026). Any country,
    // 7 to 15 digits, phone characters only.
    const phone = text(body.phone, 40)
    const phoneDigits = phone.replace(/\D/g, '').length
    const phoneOk = /^[+\d\s().-]+$/.test(phone) && phoneDigits >= 7 && phoneDigits <= 15

    const valid =
      (!wedding || (brideName.length > 1 && groomName.length > 1 && budget.length > 0)) &&
      (EVENT_TYPES as readonly string[]).includes(eventType) &&
      guests !== null &&
      isCalendarDay(eventDate) &&
      eventDate >= beirutDate() &&
      (!startTime || TIME.test(startTime)) &&
      venue.length > 1 &&
      phoneOk
    if (!valid) return json({ ok: false, message: t('error') }, 400)

    const reference = generateBookingReference()
    const name = String(customer.name ?? '').trim() || String(customer.email)
    const email = String(customer.email)

    try {
      await payload.create({
        collection: 'staff-requests',
        overrideAccess: true,
        data: {
          reference,
          role,
          status: 'new',
          customer: Number(customer.id),
          name,
          email,
          phone,
          eventType: eventType as (typeof EVENT_TYPES)[number],
          guests,
          eventDate,
          ...(startTime ? { startTime } : {}),
          ...(hours ? { hours } : {}),
          venue,
          ...(wedding ? { brideName, groomName, budget } : {}),
          ...(text(body.notes, 1000) ? { notes: text(body.notes, 1000) } : {}),
          locale,
        },
      })
    } catch (error) {
      await reportError(error, { source: 'staff-request', path: '/booking/staff-request' })
      return json({ ok: false, message: t('error') }, 500)
    }

    // The guest's copy. Never fails the request.
    try {
      // `kind` picks the singular in English ("your hostess request", 14 December
      // 2026); the other languages name the role.
      const subject = wedding
        ? t('weddingEmailSubject')
        : t('emailSubject', { role: guestRoleLabel({ role }, t), kind: String(role) })
      const intro = wedding ? t('weddingEmailIntro') : t('emailIntro')
      const couple: [string, string][] = wedding
        ? [
            [t('brideName'), brideName],
            [t('groomName'), groomName],
          ]
        : []
      // The Tourism Magazine design, like every other email (2 December 2026).
      const { html } = renderSimpleEmail({
        locale,
        heading: subject,
        paragraphs: [`${name},`, intro],
        rows: [
          [t('reference'), reference],
          ...couple,
          [t('date'), `${eventDate}${startTime ? ` ${startTime}` : ''}`],
          [t('guests'), String(guests)],
          [t('venue'), venue],
        ],
      })
      await payload.sendEmail({
        to: email,
        subject,
        html,
        text: [
          `${name},`,
          '',
          intro,
          '',
          `${t('reference')}: ${reference}`,
          ...couple.map(([label, value]) => `${label}: ${value}`),
          `${t('date')}: ${eventDate}${startTime ? ` ${startTime}` : ''}`,
          `${t('guests')}: ${guests}`,
          `${t('venue')}: ${venue}`,
          '',
          'Vardenia',
        ].join('\n'),
      })
    } catch (error) {
      await reportError(error, { source: 'staff-request.email', extra: { reference } })
    }

    return json({ ok: true, reference, email }, 201)
  },
  RATE_LIMIT.WRITE_PER_WINDOW,
  // Counted in the database (21 November 2026, authentication audit). Its own
  // counters since 22 November 2026: 20 a minute per account, 120 per
  // connection (lib/rate-limit).
  { action: 'staff-request', perAccount: true },
)
