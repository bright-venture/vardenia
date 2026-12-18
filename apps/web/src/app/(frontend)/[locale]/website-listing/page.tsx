import type { Metadata } from 'next'
import { getPayload } from 'payload'
import config from '../../../../payload.config'
import { getPlaceSettings } from '../../../../lib/place-settings'
import { formatMoney, DEFAULT_HOLD_MINUTES } from '../../../../components/places/flow-client'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { isLocale, type Locale } from '@vardenia/i18n'
import styles from './website-listing.module.css'
import { WebsiteListingForm } from '../../../../components/places/WebsiteListingForm'
import { LinkArrow } from '../../../../components/LinkArrow'
import { Link } from '../../../../i18n/routing'
import { currentOwner } from '../../../../lib/session'

/**
 * The website-only form (7 December 2026): a listing on the Vardenia website
 * with no magazine page (tier Bronze). Reached from the line under the
 * magazine places intro. The owner pays the full price in one payment (the
 * Settings' Website listings price), then the team reviews it. Not in the
 * sitemap and not indexed, like /magazine-places.
 */

export const dynamic = 'force-dynamic'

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
  // A signed-in partner adding another place keeps their own email, so the place
  // is added to their account (hooks/linkPartnerOnPublish).
  const owner = await currentOwner().catch(() => null)
  const settings = await getPayload({ config })
    .then((payload) => getPlaceSettings(payload))
    .catch(() => null)
  const annualPrice =
    settings?.websitePrice != null
      ? t('flow.price', { amount: formatMoney(settings.websitePrice, settings.currency, locale) })
      : null

  return (
    <main className={styles.page}>
      <header className={styles.opening}>
        <div className={styles.intro}>
          <h1>{t('website.title')}</h1>
          <p>{t('website.intro')}</p>
        </div>
        <Link href="/magazine-places" className={styles.magazineLink}>
          {t('website.magazineLink')} <LinkArrow />
        </Link>
      </header>
      <div className={styles.workspace}>
        <WebsiteListingForm
          locale={locale as Locale}
          annualPrice={annualPrice}
          holdMinutes={settings?.holdMinutes ?? DEFAULT_HOLD_MINUTES}
          {...(owner?.email ? { lockedEmail: owner.email } : {})}
        />
      </div>
    </main>
  )
}
