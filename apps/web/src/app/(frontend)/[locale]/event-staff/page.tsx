import { publicPageCopy } from '../../../../lib/public-page-copy'
import { EnglishPageSchema } from '../../../../components/EnglishPageSchema'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { EVENT_STAFF_COMING_SOON, EVENT_STAFF_ROLES, EVENT_STAFF_SECTION } from '@vardenia/core'
import { isLocale, type Locale } from '@vardenia/i18n'
import { ArrowRight, ConciergeBell, HandPlatter } from 'lucide-react'
import { Link } from '../../../../i18n/routing'
import { PageHero } from '../../../../components/editorial/PageHero'
import { ComingSoonNotice, DesktopOpeningNotice } from '../../../../components/ComingSoonNotice'
import { buildMetadata } from '../../../../lib/seo'
import { sectionName, sectionSummary } from '../../../../lib/labels'

/**
 * Event Staff, the seventh section (18 November 2026): two choices,
 * Hostesses and Waiters, each opening a request form. No listings.
 */

interface Props {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) return {}
  return buildMetadata({
    seo: null,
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

export default async function EventStaffPage({ params }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)
  const t = await getTranslations('eventStaff')

  return (
    <main data-staff-opening={EVENT_STAFF_COMING_SOON || undefined}>
      <EnglishPageSchema
        locale={locale}
        path={'/event-staff'}
        name={publicPageCopy['/event-staff'].title}
        description={publicPageCopy['/event-staff'].description}
        type="CollectionPage"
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
        <section className="mx-auto max-w-5xl px-6 py-12 sm:py-16">
          <h2 className="font-display text-ink-900 text-3xl">{t('chooseRole')}</h2>
          <ul className="mt-8 grid gap-5 sm:grid-cols-2">
            {EVENT_STAFF_ROLES.map((role) => {
              const Icon = role.slug === 'waiters' ? HandPlatter : ConciergeBell
              const name = t(`role_${role.slug}`)
              return (
                <li key={role.slug} className="flex">
                  {/*
                   * The whole card is the link, with one button-shaped label
                   * pinned to its foot so both cards line up whatever the
                   * length of the description (in Arabic it runs longer).
                   * Outline, not solid: two choices of equal weight.
                   */}
                  <Link
                    href={`/${EVENT_STAFF_SECTION.path}/${role.slug}`}
                    className="border-ink-100 bg-surface-raised hover:border-ink-300 focus-visible:ring-gold-300 group flex w-full flex-col rounded-md border p-6 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:p-8"
                  >
                    <span className="bg-gold-100 text-gold-700 flex size-12 items-center justify-center rounded-md">
                      <Icon className="size-6" strokeWidth={1.5} aria-hidden />
                    </span>
                    <span className="font-display text-ink-900 mt-6 block text-3xl">{name}</span>
                    <span className="text-ink-700 mt-3 block text-base leading-relaxed">
                      {role.slug === 'waiters' ? t('waitersBody') : t('hostessesBody')}
                    </span>
                    <span className="mt-auto pt-8">
                      <span className="border-ink-100 text-ink-900 group-hover:bg-cedar-900 group-hover:text-surface-base group-hover:border-cedar-900 inline-flex h-11 items-center gap-2 rounded-md border px-5 text-sm font-medium transition-colors duration-200 motion-reduce:transition-none">
                        {t('requestTitle', { role: name })}
                        <ArrowRight
                          className="size-4 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
                          aria-hidden
                        />
                      </span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </main>
  )
}
