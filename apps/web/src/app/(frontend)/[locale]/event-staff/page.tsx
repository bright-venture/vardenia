import { publicPageCopy } from '../../../../lib/public-page-copy'
import { PublicPageSchema } from '../../../../components/PublicPageSchema'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { EVENT_STAFF_COMING_SOON, EVENT_STAFF_SECTION } from '@vardenia/core'
import { isLocale, type Locale } from '@vardenia/i18n'
import { StaffRequestForm } from '../../../../components/StaffRequestForm'
import { currentCustomer } from '../../../../lib/session'
import { beirutDate } from '../../../../lib/beirut'
import { isStaffSelection, validStaffCount } from '../../../../lib/staff-selection'
import { getPayload } from 'payload'
import config from '../../../../payload.config'
import { PageHero } from '../../../../components/editorial/PageHero'
import { ComingSoonNotice, DesktopOpeningNotice } from '../../../../components/ComingSoonNotice'
import { buildMetadata } from '../../../../lib/seo'
import { sectionName, sectionSummary } from '../../../../lib/labels'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function initialGuestCount(value: string | string[] | undefined) {
  return typeof value === 'string' && /^\d+$/.test(value) && validStaffCount(Number(value))
    ? value
    : '50'
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) return {}
  return buildMetadata({
    seo: { noIndex: EVENT_STAFF_COMING_SOON },
    title:
      locale === 'en'
        ? publicPageCopy['/event-staff'].title
        : sectionName(EVENT_STAFF_SECTION, locale),
    description:
      locale === 'en'
        ? publicPageCopy['/event-staff'].description
        : sectionSummary(EVENT_STAFF_SECTION, locale),
    path: `/${EVENT_STAFF_SECTION.path}`,
    locale,
  })
}

export default async function EventStaffPage({ params, searchParams }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)
  const t = await getTranslations('eventStaff')
  const query = await searchParams
  const customer = EVENT_STAFF_COMING_SOON ? null : await currentCustomer()
  let phone = ''
  if (customer?.verified) {
    const payload = await getPayload({ config })
    const doc = await payload
      .findByID({
        collection: 'customers',
        id: customer.id,
        depth: 0,
        select: { phone: true },
        overrideAccess: true,
      })
      .catch(() => null)
    phone = doc?.phone ?? ''
  }

  return (
    <main data-staff-opening={EVENT_STAFF_COMING_SOON || undefined}>
      <PublicPageSchema
        locale={locale}
        path={'/event-staff'}
        name={
          locale === 'en'
            ? publicPageCopy['/event-staff'].title
            : sectionName(EVENT_STAFF_SECTION, locale)
        }
        description={locale === 'en' ? publicPageCopy['/event-staff'].description : t('intro')}
      />
      <PageHero
        title={sectionName(EVENT_STAFF_SECTION, locale as Locale)}
        intro={t('intro')}
        photo="event-staff"
        locale={locale as Locale}
      >
        {EVENT_STAFF_COMING_SOON && locale === 'en' && (
          <DesktopOpeningNotice body="eventStaffBody" />
        )}
      </PageHero>
      {/* Coming soon (25 November 2026): no request forms until it opens. */}
      {EVENT_STAFF_COMING_SOON ? (
        <ComingSoonNotice body="eventStaffBody" />
      ) : (
        <section
          id="request"
          aria-labelledby="request-heading"
          className="mx-auto max-w-3xl scroll-mt-28 px-6 pb-16 pt-8"
        >
          <h2 id="request-heading" className="font-display text-ink-900 text-3xl">
            {t('chooseRole')}
          </h2>
          <StaffRequestForm
            initialRole={isStaffSelection(query.role) ? query.role : undefined}
            initialGuests={initialGuestCount(query.guests)}
            locale={locale}
            today={beirutDate()}
            account={
              customer
                ? { name: customer.name, email: customer.email, phone, verified: customer.verified }
                : null
            }
          />
        </section>
      )}
    </main>
  )
}
