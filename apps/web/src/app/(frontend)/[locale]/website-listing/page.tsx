import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { isLocale, type Locale } from '@vardenia/i18n'
import styles from '../magazine-places/magazine-places.module.css'
import { WebsiteListingForm } from '../../../../components/places/WebsiteListingForm'
import { LinkArrow } from '../../../../components/LinkArrow'
import { Link } from '../../../../i18n/routing'

/**
 * The website-only form (7 December 2026): a listing on the Vardenia website
 * with no magazine page (tier Bronze). Reached from the line under the
 * magazine places intro. The owner pays the full price in one payment (the
 * Settings' Website listings price), then the team reviews it. Not in the
 * sitemap and not indexed, like /magazine-places.
 */

interface Props {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) return {}
  const t = await getTranslations({ locale, namespace: 'magazinePlaces' })
  return { title: t('website.title'), robots: { index: false, follow: false } }
}

export default async function WebsiteListingPage({ params }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)
  const t = await getTranslations('magazinePlaces')

  return (
    <main className={styles.sales}>
      <header className={styles.salesTitle}>
        <h1>{t('website.title')}</h1>
        <p>{t('website.intro')}</p>
        <p data-magazine-link>
          {t('website.magazineLead')}{' '}
          <Link href="/magazine-places" className="vd-text-link whitespace-nowrap">
            {t('website.magazineLink')} <LinkArrow />
          </Link>
        </p>
      </header>
      <div className={styles.websiteForm}>
        <WebsiteListingForm locale={locale as Locale} />
      </div>
    </main>
  )
}
