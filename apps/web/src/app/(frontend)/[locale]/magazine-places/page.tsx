import type { Metadata } from 'next'
import Image from 'next/image'
import styles from './magazine-places.module.css'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { isLocale, type Locale } from '@vardenia/i18n'
import { PageHero } from '../../../../components/editorial/PageHero'
import { PlaceSubmissionForm } from '../../../../components/places/PlaceSubmissionForm'
import { hiddenPages } from '../../../../lib/hidden-pages'
import { ButtonLink } from '../../../../components/ui'

/**
 * Where businesses book a place in the printed magazine (19 November 2026).
 * Reached from its own QR code (target "The magazine places page").
 *
 * The English desktop edition opens with a printed spread. The form is
 * the "add your place" submission (components/places): it creates a draft
 * listing with a reserved page number, for the team to review. The team finds
 * them under Directory > Listings, where the State column reads Draft,
 * Published, Rejected or Expired (20 November 2026; the separate "magazine
 * place requests" it replaced were removed).
 * Not in the sitemap and not indexed: it is for businesses holding the code.
 */

interface Props {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ view?: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) return {}
  const t = await getTranslations({ locale, namespace: 'magazinePlaces' })
  return { title: t('title'), robots: { index: false, follow: false } }
}

export default async function MagazinePlacesPage({ params, searchParams }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)
  const t = await getTranslations('magazinePlaces')
  const tNav = await getTranslations('nav')

  // The open magazine, the photograph the menu used to carry (designer,
  // 29 Nov 2026), in place of the Beirut spread.
  const spread = (
    <figure className={styles.spread}>
      <Image
        src="/journey/vardenia-magazine-open-v1.webp"
        alt="The Vardenia magazine, open on a spread"
        width={1536}
        height={1024}
        sizes="(min-width: 1051px) 48vw, 100vw"
        priority
      />
    </figure>
  )
  // "More info" sits here, not in the menu (designer, 29 Nov 2026): the page
  // for a business that wants to know more before booking.
  const moreInfo = (await hiddenPages()).includes('add-your-business') ? null : (
    <ButtonLink href="/add-your-business" variant="outline">
      {tNav('moreInfo')}
    </ButtonLink>
  )

  if (locale === 'en' && (await searchParams).view === 'sales') {
    return (
      <main className={styles.sales}>
        <header className={styles.salesTitle}>
          <h1>{t('title')}</h1>
          <p>Choose a page, build the listing, then add the owner’s details.</p>
        </header>
        <PlaceSubmissionForm locale={locale} salesView />
      </main>
    )
  }

  return (
    <main className={locale === 'en' ? styles.page : undefined}>
      <PageHero title={t('title')} intro={t('intro')} locale={locale as Locale} media={spread} />
      {locale === 'en' && (
        <header className={styles.opening}>
          <div>
            <h1>{t('title')}</h1>
            <p>{t('intro')}</p>
            <div className={styles.actions}>
              <a href="#places-form" className={styles.start}>
                {t('formTitle')} <span aria-hidden>↓</span>
              </a>
              {moreInfo}
            </div>
          </div>
          {spread}
        </header>
      )}
      <div className={`${styles.workspace} mx-auto max-w-6xl px-6 py-12`}>
        {locale !== 'en' && moreInfo ? <p className="mb-10">{moreInfo}</p> : null}
        <section aria-labelledby="places-form">
          <h2 id="places-form" className="font-display text-ink-900 text-[32px] leading-tight">
            {t('formTitle')}
          </h2>
          <PlaceSubmissionForm locale={locale as Locale} />
        </section>
      </div>
    </main>
  )
}
