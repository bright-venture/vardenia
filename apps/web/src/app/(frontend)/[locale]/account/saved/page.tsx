import { RegistrationInvite } from '../../../../../components/RegistrationInvite'
import { ReaderDeskNav } from '../../../../../components/account/ReaderDeskNav'
import { AccountEmptyState } from '../../../../../components/account/AccountEmptyState'
import { PageHero } from '../../../../../components/editorial/PageHero'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { isLocale, type Locale } from '@vardenia/i18n'
import { Link } from '../../../../../i18n/routing'
import { currentCustomer } from '../../../../../lib/session'
import { savedListingsForCurrent } from '../../../../../lib/saved'
import { ListingCard } from '../../../../../components/ListingCard'
import { publicWeeklyHours } from '../../../../../lib/hours'
import type { MediaField } from '../../../../../lib/media'
import { SavedPlace } from '../../../../../components/account/SavedPlace'

/**
 * The shortlist as a page.
 *
 * `force-dynamic` and `noindex` for the same reason the account page is: it is
 * one person's list, and the rest of the site is prerendered. The saves are
 * filtered to the signed-in customer by the SavedListings collection's own
 * access rule in the database - see lib/saved, which is why no customer id is
 * written here.
 */

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'account' })
  return { title: t('savedTitle'), robots: { index: false, follow: false } }
}

export default async function SavedPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const t = await getTranslations('account')
  const customer = await currentCustomer()

  if (!customer) {
    return (
      <main data-ui data-gate="saved" className="vd-account-gate">
        <PageHero title={t('savedTitle')} intro={t('signInToSaved')} place={1} locale={locale}>
          <Link href="/account/login?next=/account/saved" className="vd-button">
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

  const listings = await savedListingsForCurrent(locale as Locale)

  return (
    <main className="reader-shell">
      <ReaderDeskNav name={customer.name} current="/account/saved" t={t} />
      <div className="reader-content reader-saved">
        <h1>{t('savedTitle')}</h1>
        {listings.length > 0 ? (
          <>
            <p>{t('savedSubtitle')}</p>
            <div className="reader-grid vd-listing-grid grid">
              {listings.map((place, index) => (
                <SavedPlace key={place.id} slug={place.slug ?? ''} name={place.name ?? ''}>
                  <ListingCard
                    slug={place.slug ?? ''}
                    name={place.name ?? ''}
                    tagline={place.tagline}
                    category={place.category}
                    region={place.region}
                    town={place.town}
                    townAr={place.townAr}
                    verified={place.verified}
                    heroImage={place.heroImage as MediaField}
                    openingHours={publicWeeklyHours(place.openingHours, place.subcategories)}
                    priority={index === 0}
                    sizes="(max-width:639px) 100vw, (max-width:1023px) 50vw, 420px"
                    locale={locale}
                  />
                </SavedPlace>
              ))}
            </div>
          </>
        ) : (
          <AccountEmptyState
            kind="saved"
            message={t('noSaved')}
            action={{ href: '/directory', label: t('browse') }}
          />
        )}
      </div>
    </main>
  )
}
