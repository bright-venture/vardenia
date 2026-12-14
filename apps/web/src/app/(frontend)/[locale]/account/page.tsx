import { staffSummary } from '../../../../lib/staff-selection'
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
import { beirutDate, beirutDayLabel, formatBeirut } from '../../../../lib/beirut'
import { LINK, NOTICE_INFO } from '../../../../components/formStyles'
import { SignOutButton } from '../../../../components/SignOutButton'
import { CancelBookingButton } from '../../../../components/CancelBookingButton'
import { ChangeEmail, ChangeName, ChangePassword } from '../../../../components/ProfileForms'
import { reviewEligibility } from '../../../../lib/review-eligibility'
import { bookingCancelState } from '../../../../lib/cancel-notice'
import { offerTodayFor } from '../../../../lib/booking-kind'
import { StaffRequestCancel } from '../../../../components/StaffRequestCancel'
import { STAFF_REQUEST_CANCELLABLE } from '../../../../collections/StaffRequests'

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

export default async function AccountPage({ params }: { params: Promise<{ locale: string }> }) {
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
          <Link href="/account/signup" className="vd-text-link">
            {t('signUp')}
          </Link>
        </PageHero>
      </main>
    )
  }

  const [bookings, reviewed] = await Promise.all([customerBookings(), customerReviewedListings()])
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
  for (const booking of [...upcoming, ...past]) {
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
    <main data-ui className="vd-account-page mx-auto max-w-3xl px-6 py-16">
      {locale === 'en' && <ReaderDeskNav t={t} current="/account" />}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-ink-900 text-3xl">{t('title')}</h1>
          <p className="text-ink-500 mt-2 text-sm">{customer.email}</p>
          {locale === 'en' && (
            <a hidden className="vd-reader-bookings-jump" href="#reader-bookings">
              {t('bookings')} <span aria-hidden>↓</span>
            </a>
          )}
          <p className="vd-account-shortcuts mt-3 flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/account/passport" className={LINK}>
              {t('passportLink')}
            </Link>
            <Link href="/account/saved" className={LINK}>
              {t('savedLink')}
            </Link>
          </p>
        </div>
        <SignOutButton />
      </header>

      {/* Shown rather than enforced. An unverified customer can still hold
          bookings, because a guest booking creates the record before anybody has
          proven the address - telling them why the verification mail is sitting
          in their inbox is more use than locking the page. */}
      {customer.verified ? null : <p className={`${NOTICE_INFO} mt-8`}>{t('verifyBanner')}</p>}

      {/* Details before bookings, because this is the part of the page that is
          about them rather than about a restaurant. Each row is closed at rest,
          so the page still opens as a short summary of what is true rather than
          as a settings panel. */}
      <h2 id="reader-details" className="text-ink-500 mt-12 text-xs uppercase tracking-widest">
        {t('details')}
      </h2>

      <div className="mt-4">
        <ChangeName current={customer.name} />
        <ChangeEmail current={customer.email} />
        <ChangePassword />
      </div>

      <h2
        id="reader-bookings"
        tabIndex={-1}
        className="text-ink-500 mt-12 text-xs uppercase tracking-widest"
      >
        {t('bookings')}
      </h2>

      {bookings.length === 0 ? (
        <div className="mt-6">
          <p className="text-ink-500">{t('noBookings')}</p>
          <Link href="/directory" className={`${LINK} mt-3 inline-block`}>
            {t('browse')}
          </Link>
        </div>
      ) : (
        <>
          {upcoming.length > 0 ? (
            <BookingList
              title={t('upcoming')}
              bookings={upcoming}
              locale={locale as Locale}
              invite={invite}
            />
          ) : null}
          {past.length > 0 ? (
            <BookingList
              title={t('past')}
              bookings={past}
              locale={locale as Locale}
              invite={invite}
            />
          ) : null}
        </>
      )}
      <StaffRequestList customerId={customer.id} />

      {/* At the bottom, quiet, and a link rather than a button. Closing an
          account is irreversible and takes upcoming reservations with it; it
          should take a deliberate navigation rather than a stray tap. */}
      <p className="border-ink-100 mt-16 border-t pt-8">
        <Link
          href="/account/close"
          className="text-ink-500 hover:text-ink-900 text-xs underline underline-offset-4"
        >
          {t('closeAccount')}
        </Link>
      </p>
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

  return (
    <section className="mt-6">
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
            <li
              key={booking.id}
              data-status={booking.status}
              className="vd-reservation border-ink-100 bg-surface-raised rounded-md border p-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                {slug ? (
                  <Link href={`/directory/${slug}`} className="text-ink-900 font-semibold">
                    {name}
                  </Link>
                ) : (
                  <span className="text-ink-900 font-semibold">{name}</span>
                )}
                <span className="text-ink-500 text-xs uppercase tracking-wider">
                  {status(booking.status as BookingStatus)}
                </span>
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
                <p dir="auto" className="text-ink-700 border-ink-100 mt-3 border-s-2 ps-3 text-sm">
                  {t('venueSaid', { reason: booking.declineReason })}
                </p>
              ) : null}
              {/* A restaurant's offer for today, written beside its refusal.
                  Restaurants only, like the email (lib/booking-kind). */}
              {booking.status === 'cancelled' && offerTodayFor(booking) ? (
                <p dir="auto" className="text-ink-700 border-ink-100 mt-2 border-s-2 ps-3 text-sm">
                  {t('venueOffers', { availability: offerTodayFor(booking) ?? '' })}
                </p>
              ) : null}

              <p className="text-ink-500 mt-1 text-xs">
                {t('reference')} <span className="select-all font-mono">{booking.reference}</span>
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
                      {t(cancel.wording === 'stay' ? 'cancelClosedRuleStay' : 'cancelClosedRule', {
                        place: name,
                        hours: cancel.noticeHours,
                      })}
                    </p>
                  ) : null}
                  <p className="text-ink-700 mt-1">
                    {t(cancel.wording === 'stay' ? 'cancelClosedActionStay' : 'cancelClosedAction')}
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
      <h2 className="text-ink-500 mt-12 text-xs uppercase tracking-widest">{t('accountTitle')}</h2>
      <ul className="border-ink-100 mt-4 divide-y border-y">
        {result.docs.map((doc) => {
          const d = doc as unknown as Record<string, unknown>
          return (
            <li
              key={String(d.id)}
              className="flex flex-wrap items-baseline justify-between gap-3 py-3"
            >
              <span className="text-ink-900">
                {staffSummary(doc, t('role_hostesses'), t('role_waiters'))} ·{' '}
                <span dir="ltr">{String(d.eventDate ?? '')}</span> · {t('guests')}:{' '}
                {String(d.guests ?? '')}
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
