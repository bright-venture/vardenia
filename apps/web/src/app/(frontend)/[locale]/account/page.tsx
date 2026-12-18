import { RegistrationInvite } from '../../../../components/RegistrationInvite'
import { ReaderDeskNav } from '../../../../components/account/ReaderDeskNav'
import { PageHero } from '../../../../components/editorial/PageHero'
import type { Metadata } from 'next'
import { Phone } from 'lucide-react'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { getPayload } from 'payload'
import config from '../../../../payload.config'
import { dataLocale, isLocale, type Locale } from '@vardenia/i18n'
import type { BookingStatus } from '@vardenia/core'
import { Link } from '../../../../i18n/routing'
import {
  currentCustomer,
  customerBookings,
  customerReviewedListings,
  partitionBookings,
} from '../../../../lib/session'
import { beirutDate, beirutDayLabel, formatBeirut, dateLocale } from '../../../../lib/beirut'
import { LINK, NOTICE_INFO } from '../../../../components/formStyles'
import { BookingPeriods } from '../../../../components/account/BookingPeriods'
import { AccountEmptyState } from '../../../../components/account/AccountEmptyState'
import { CancelBookingButton } from '../../../../components/CancelBookingButton'
import { ChangeEmail, ChangeName, ChangePassword } from '../../../../components/ProfileForms'
import { reviewEligibility } from '../../../../lib/review-eligibility'
import { bookingCancelState } from '../../../../lib/cancel-notice'
import { offerTodayFor } from '../../../../lib/booking-kind'
import { StaffRequestCancel } from '../../../../components/StaffRequestCancel'
import { STAFF_REQUEST_CANCELLABLE } from '../../../../collections/StaffRequests'
import { guestRoleLabel } from '../../../../lib/staff-request-roles'

/**
 * What a customer sees of themselves: their bookings, and a way out.
 *
 * # Never cached, never indexed
 *
 * `force-dynamic` because the page is somebody's booking history and the whole
 * site is otherwise prerendered - a cached account page is one reader's
 * reservations served to the next. `noindex` for the same reason one step
 * further out: a crawler that reached this while a session cookie was somehow
 * present would put a customer's name in a search result.
 *
 * The bookings themselves are filtered by the Bookings collection's own access
 * rule, in the database, keyed on the authenticated user. See lib/session for
 * why that constraint is not written here.
 */

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'account' })
  return { title: t('title'), robots: { index: false, follow: false } }
}

export default async function AccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ view?: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const t = await getTranslations('account')
  const customer = await currentCustomer()

  if (!customer) {
    return (
      <main data-ui data-gate="overview" className="vd-account-gate">
        <PageHero title={t('title')} intro={t('signInToSee')} place={1} locale={locale}>
          <Link href="/account/login" className="vd-button">
            {t('signIn')} <span aria-hidden>↗</span>
          </Link>
          <RegistrationInvite>
            <Link href="/account/signup" className="vd-text-link">
              {t('signUp')}
            </Link>
          </RegistrationInvite>
        </PageHero>
      </main>
    )
  }

  if ((await searchParams).view === 'details') {
    return (
      <main className="reader-shell">
        <ReaderDeskNav name={customer.name} current="/account?view=details" t={t} />
        <section className="reader-content reader-profile">
          <h1 id="reader-details">{t('details')}</h1>
          {!customer.verified && <p className={NOTICE_INFO}>{t('verifyBanner')}</p>}
          <div className="reader-fields">
            <ChangeName current={customer.name} />
            <ChangeEmail current={customer.email} />
            <ChangePassword />
          </div>
          <Link href="/account/close" className="reader-close">
            {t('closeAccount')}
          </Link>
        </section>
      </main>
    )
  }

  const [bookings, reviewed] = await Promise.all([customerBookings(), customerReviewedListings()])
  // The query is newest first. Reverse upcoming for the next visit first.
  // The clock lives in lib/session, not here. See partitionBookings.
  const { upcoming, past } = partitionBookings(bookings)

  /*
   * One invitation per place, on its most recent finished booking. A guest can
   * review a place once, and four past dinners at Em Sherif offered the link
   * four times. The rule is createReview's (lib/review-eligibility): a booking
   * the business marked completed, at a published, bookable listing not yet
   * reviewed.
   */
  const invite = new Set<string>()
  const offered = new Set<string>()
  for (const booking of past) {
    // Walk-ins may be reviewed from the directory, but a reservation only
    // prompts for a review once the venue marks that visit complete.
    if (booking.status !== 'completed') continue
    const business = booking.business
    if (typeof business !== 'object' || !business?.slug) continue
    const place = String(business.id)
    const published = (business as { _status?: string })._status !== 'draft'
    const verdict = reviewEligibility({
      status: booking.status,
      guestAnswer: booking.guestAnswer,
      subcategories: (business as { subcategories?: string[] | null }).subcategories,
      bookingEnabled: (business as { booking?: { enabled?: boolean } | null }).booking?.enabled,
      alreadyReviewed: reviewed.has(place),
    })
    if (!published || !verdict.ok || offered.has(place)) continue
    offered.add(place)
    invite.add(String(booking.id))
  }

  return (
    <main className="reader-shell">
      <ReaderDeskNav name={customer.name} current="/account" t={t} />
      <div className="reader-content">
        <h1 id="reader-bookings">{t('bookings')}</h1>
        {!customer.verified && <p className={NOTICE_INFO}>{t('verifyBanner')}</p>}
        {bookings.length === 0 ? (
          <AccountEmptyState
            kind="bookings"
            message={t('noBookings')}
            action={{ href: '/directory', label: t('browse') }}
          />
        ) : (
          <BookingPeriods
            upcomingCount={upcoming.length}
            pastCount={past.length}
            upcoming={
              upcoming.length ? (
                <BookingList
                  title={t('upcoming')}
                  bookings={upcoming.slice().reverse()}
                  locale={locale}
                  invite={invite}
                />
              ) : null
            }
            past={
              past.length ? (
                <BookingList title={t('past')} bookings={past} locale={locale} invite={invite} />
              ) : null
            }
          />
        )}
        <StaffRequestList customerId={customer.id} />
      </div>
    </main>
  )
}

type BookingDoc = Awaited<ReturnType<typeof customerBookings>>[number]

async function BookingList({
  title,
  bookings,
  locale,
  invite,
}: {
  title: string
  /** `ended` is attached by partitionBookings, which owns the clock. */
  bookings: (BookingDoc & { ended: boolean })[]
  locale: Locale
  /** Bookings that carry the review invitation, as id strings. See AccountPage. */
  invite: Set<string>
}) {
  const status = await getTranslations('bookingStatus')
  const t = await getTranslations('booking')
  const partner = await getTranslations('partner')
  const now = new Date()
  const month = new Intl.DateTimeFormat(dateLocale(locale), {
    timeZone: 'Asia/Beirut',
    month: 'short',
  })
  const day = new Intl.DateTimeFormat(dateLocale(locale), {
    timeZone: 'Asia/Beirut',
    day: 'numeric',
  })

  return (
    <section className="reader-list">
      <h3 className="text-ink-500 text-sm font-semibold">{title}</h3>
      <ul className="mt-3 flex flex-col gap-3">
        {bookings.map((booking) => {
          // depth: 1 resolves the relationship, but a booking whose listing was
          // deleted still has to render rather than crash the page.
          const business = booking.business
          const name = typeof business === 'object' && business ? (business.name ?? '') : ''
          const slug = typeof business === 'object' && business ? (business.slug ?? '') : ''
          // The listing's public phone, for the call button once online cancellation closes.
          const phone =
            typeof business === 'object' && business
              ? String(
                  (business as { contact?: { phone?: unknown } | null }).contact?.phone ?? '',
                ).trim()
              : ''
          /*
           * A stay by its nights, a table by its time. A three-night stay read
           * "Sat 15 Aug, 14:00" and nothing about when it ended.
           */
          const firstDay = beirutDate(new Date(booking.start))
          const lastDay = beirutDate(new Date(booking.end))
          const nights =
            lastDay > firstDay
              ? Math.round(
                  (Date.parse(`${lastDay}T00:00:00Z`) - Date.parse(`${firstDay}T00:00:00Z`)) /
                    86_400_000,
                )
              : 0

          /*
           * The listing's cancellation notice (Task 7; a hotel or guest house
           * too since Task 12b, worded for the property): its current
           * value, read with the booking. Inside it the cancel button goes and
           * the rule stays, so the guest knows to call; the guard refuses the
           * same cancel on the server.
           */
          const cancel = bookingCancelState(booking, now)

          const canReview = invite.has(String(booking.id))
          return (
            <li key={booking.id} data-status={booking.status} className="reader-booking">
              <time aria-hidden="true" dateTime={firstDay}>
                <span>{month.format(new Date(booking.start))}</span>
                <strong>{day.format(new Date(booking.start))}</strong>
              </time>
              <div className="reader-reservation">
                <div className="reader-venue">
                  {slug ? (
                    <Link href={`/directory/${slug}`} className="text-ink-900 font-semibold">
                      {name}
                    </Link>
                  ) : (
                    <span className="text-ink-900 font-semibold">{name}</span>
                  )}
                  <span className="reader-status">{status(booking.status as BookingStatus)}</span>
                </div>

                <p className="text-ink-700 mt-2 text-sm">
                  {nights > 0
                    ? t('stayDates', {
                        from: beirutDayLabel(new Date(booking.start), dataLocale(locale)),
                        to: beirutDayLabel(new Date(booking.end), dataLocale(locale)),
                        nights,
                      })
                    : formatBeirut(new Date(booking.start), dataLocale(locale))}
                </p>
                <p className="text-ink-500 mt-1 text-sm">
                  {partner('people', { count: booking.partySize })}
                  {booking.roomType ? ` · ${booking.roomType}` : ''}
                </p>

                {/* The venue's own words, when it turned the booking down. They
                  were emailed and nowhere else, so the page said "Cancelled"
                  and the reason was lost with the email. */}
                {booking.status === 'cancelled' && booking.declineReason ? (
                  <p
                    dir="auto"
                    className="text-ink-700 border-ink-100 mt-3 border-s-2 ps-3 text-sm"
                  >
                    {t('venueSaid', { reason: booking.declineReason })}
                  </p>
                ) : null}
                {/* A restaurant's offer for today, written beside its refusal.
                  Restaurants only, like the email (lib/booking-kind). */}
                {booking.status === 'cancelled' && offerTodayFor(booking) ? (
                  <p
                    dir="auto"
                    className="text-ink-700 border-ink-100 mt-2 border-s-2 ps-3 text-sm"
                  >
                    {t('venueOffers', { availability: offerTodayFor(booking) ?? '' })}
                  </p>
                ) : null}

                <p className="text-ink-500 mt-1 text-xs">
                  {t('reference')}{' '}
                  <span dir="ltr" className="select-all font-mono">
                    {booking.reference}
                  </span>
                </p>

                {/* Renders nothing for a booking that is already finished, by
                  status or by clock. See CancelBookingButton - the decision is
                  availableActions', not this page's. */}
                {/* Once the deadline is past (9 December 2026): what the guest
                  cannot do, the place's own rule, and the way out, with a
                  one-tap call when the listing has a phone. Before it, the
                  deadline and the Cancel button. */}
                {cancel.deadline && cancel.deadlinePassed ? (
                  <div className="border-ink-100 mt-3 border-t pt-3 text-sm">
                    <p className="text-ink-900 font-semibold">{t('cancelClosedTitle')}</p>
                    {cancel.noticeHours ? (
                      <p className="text-ink-700 mt-1">
                        {t(
                          cancel.wording === 'stay' ? 'cancelClosedRuleStay' : 'cancelClosedRule',
                          {
                            place: name,
                            hours: cancel.noticeHours,
                          },
                        )}
                      </p>
                    ) : null}
                    <p className="text-ink-700 mt-1">
                      {t(
                        cancel.wording === 'stay' ? 'cancelClosedActionStay' : 'cancelClosedAction',
                      )}
                    </p>
                    {phone ? (
                      <a
                        href={`tel:${phone.replace(/[^\d+]/g, '')}`}
                        dir="ltr"
                        className="border-ink-300 text-ink-900 hover:border-ink-900 focus-visible:ring-gold-300 mt-3 inline-flex min-h-11 items-center gap-2 rounded-md border px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-2"
                      >
                        <Phone aria-hidden className="size-4" />
                        <span dir="auto">{t('callPlace', { place: name })}</span>
                      </a>
                    ) : null}
                  </div>
                ) : cancel.deadline ? (
                  <p className="text-ink-500 mt-3 text-sm">
                    {t(cancel.wording === 'stay' ? 'cancelNoticeUntilStay' : 'cancelNoticeUntil', {
                      time: formatBeirut(cancel.deadline, dataLocale(locale)),
                    })}
                  </p>
                ) : null}

                <CancelBookingButton
                  id={booking.id}
                  status={booking.status as BookingStatus}
                  ended={booking.ended}
                  mayCancel={cancel.mayCancel}
                />

                {canReview ? (
                  <Link
                    href={`/directory/${slug}#reviews`}
                    className={`${LINK} mt-3 inline-block text-sm`}
                  >
                    {t('writeReview')}
                  </Link>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/**
 * The guest's Event Staff requests (18 November 2026), newest first, with the
 * status the team has set. Nothing when there are none. A request the team
 * has not settled (New or Contacted) can be cancelled here (10 December 2026).
 */
async function StaffRequestList({ customerId }: { customerId: number }) {
  const payload = await getPayload({ config })
  const result = await payload.find({
    collection: 'staff-requests',
    depth: 0,
    limit: 20,
    overrideAccess: true,
    sort: '-createdAt',
    where: { customer: { equals: customerId } },
    select: {
      reference: true,
      role: true,
      hostessCount: true,
      waiterCount: true,
      eventDate: true,
      guests: true,
      status: true,
    },
  })
  if (result.docs.length === 0) return null
  const t = await getTranslations('eventStaff')
  return (
    <>
      <h2 className="reader-events">{t('accountTitle')}</h2>
      <ul className="reader-requests">
        {result.docs.map((doc) => {
          const d = doc as unknown as Record<string, unknown>
          return (
            <li
              key={String(d.id)}
              className="flex flex-wrap items-baseline justify-between gap-3 py-3"
            >
              <span className="text-ink-900">
                {guestRoleLabel(doc, t)} · <span dir="ltr">{String(d.eventDate ?? '')}</span> ·{' '}
                {t('guests')}: {String(d.guests ?? '')}
              </span>
              <span className="text-ink-500 text-sm">
                <span className="font-mono" dir="ltr">
                  {String(d.reference ?? '')}
                </span>{' '}
                · {t(`status_${String(d.status ?? 'new')}` as never)}
              </span>
              {STAFF_REQUEST_CANCELLABLE.includes(String(d.status ?? 'new')) ? (
                <StaffRequestCancel reference={String(d.reference ?? '')} />
              ) : null}
            </li>
          )
        })}
      </ul>
    </>
  )
}
