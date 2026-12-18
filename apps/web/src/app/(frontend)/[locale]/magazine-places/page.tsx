import { BUSINESS_GUIDE_HREF, businessGuide } from '../../../../lib/business-guide'
import type { Metadata } from 'next'
import styles from './magazine-places.module.css'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { isLocale, type Locale } from '@vardenia/i18n'
import { PlaceSubmissionForm } from '../../../../components/places/PlaceSubmissionForm'
import { hiddenPages } from '../../../../lib/hidden-pages'
import { LinkArrow } from '../../../../components/LinkArrow'
import { Link } from '../../../../i18n/routing'
import { currentOwner } from '../../../../lib/session'

/**
 * Where businesses book a place in the printed magazine (19 November 2026).
 * Reached from its own QR code (target "The magazine places page").
 *
 * The page is the three-step form with the page preview beside it, in every
 * language (1 December 2026). The form is the "add your place" submission
 * (components/places): it creates a draft listing with a reserved page
 * number, for the team to review. The team finds
 * them under Directory > Listings, where the State column reads Draft,
 * Published, Rejected or Expired (20 November 2026; the separate "magazine
 * place requests" it replaced were removed).
 * Not in the sitemap and not indexed: it is for businesses holding the code.
 */

interface Props {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) return {}
  const t = await getTranslations({ locale, namespace: 'magazinePlaces' })
  return { title: t('title'), robots: { index: false, follow: false } }
}

export default async function MagazinePlacesPage({ params }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)
  const t = await getTranslations('magazinePlaces')
  // A signed-in partner adding another place keeps their own email, so the place
  // joins their account (hooks/linkPartnerOnPublish).
  const owner = await currentOwner().catch(() => null)

  // "More info" sits here, not in the menu (designer, 29 Nov 2026): the page
  // for a business that wants to know more before booking. A text link at the
  // end of the intro line (4 Dec 2026; it was a button on its own row, which
  // read like a step of the form).
  const moreInfo = (await hiddenPages()).includes('add-your-business') ? null : (
    <Link href={BUSINESS_GUIDE_HREF} className="vd-text-link whitespace-nowrap" data-how-it-works>
      {businessGuide[locale].title} <LinkArrow />
    </Link>
  )

  // The three-step form with the page preview beside it (designer, 1 December
  // 2026) is the page, in every language. `?view=sales` (the tablet link
  // printed on the stand) still opens it.
  return (
    <main className={styles.sales}>
      <header className={styles.salesTitle}>
        <h1>{t('title')}</h1>
        <p>
          {t('sales.intro')}
          {moreInfo ? <> {moreInfo}</> : null}
        </p>
        {/* The website-only form (7 December 2026): a smaller line, so the
            magazine stays the main path. */}
        <p data-website-link>
          {t('website.linkLead')}{' '}
          <Link href="/website-listing" className="vd-text-link whitespace-nowrap">
            {t('website.link')} <LinkArrow />
          </Link>
        </p>
      </header>
      <PlaceSubmissionForm
        locale={locale as Locale}
        salesView
        {...(owner?.email ? { lockedEmail: owner.email } : {})}
      />
    </main>
  )
}
