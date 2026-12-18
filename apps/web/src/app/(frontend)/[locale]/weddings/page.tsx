import { RegistrationInvite } from '../../../../components/RegistrationInvite'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { sectionForPath } from '@vardenia/core'
import { isLocale, type Locale } from '@vardenia/i18n'
import config from '../../../../payload.config'
import { Link } from '../../../../i18n/routing'
import { PublicPageSchema } from '../../../../components/PublicPageSchema'
import { PageHero } from '../../../../components/editorial/PageHero'
import { WeddingRequestForm } from '../../../../components/WeddingRequestForm'
import { NOTICE_INFO, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../../../components/formStyles'
import { notFoundIfHidden } from '../../../../lib/hidden-pages'
import { currentCustomer } from '../../../../lib/session'
import { buildMetadata } from '../../../../lib/seo'
import { sectionSeoCopy } from '../../../../lib/section-seo'
import { sectionName } from '../../../../lib/labels'
import { beirutDate } from '../../../../lib/beirut'

/**
 * Weddings (14 December 2026): no listings, a request for a wedding planner
 * arranged by the Vardenia team, like Event Staff. Its own route, so the
 * section route ([section]) no longer renders it.
 *
 * Rendered per request, because it reads the session: a guest must be signed
 * in, and the form arrives filled in with their name, email and phone.
 */

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ locale: string }>
}

const section = sectionForPath('weddings')!

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) return {}
  return buildMetadata({
    seo: undefined,
    ...sectionSeoCopy(section, locale),
    path: '/weddings',
    locale,
  })
}

export default async function WeddingsPage({ params }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  // An admin can still hide the section (Settings, Pages).
  await notFoundIfHidden('weddings')
  setRequestLocale(locale)

  const t = await getTranslations('eventStaff')
  const tb = await getTranslations('booking')
  const customer = await currentCustomer()
  const next = '/weddings'
  const seo = sectionSeoCopy(section, locale)

  let phone = ''
  if (customer) {
    const payload = await getPayload({ config })
    const doc = await payload
      .findByID({ collection: 'customers', id: customer.id, depth: 0, overrideAccess: true })
      .catch(() => null)
    phone = String((doc as { phone?: unknown } | null)?.phone ?? '')
  }

  return (
    <main data-section="weddings">
      <PublicPageSchema
        locale={locale}
        path="/weddings"
        name={seo.title}
        description={seo.description}
        type="WebPage"
      />
      <PageHero
        title={sectionName(section, locale as Locale)}
        intro={t('weddingIntro')}
        photo="weddings"
        place={5}
        locale={locale as Locale}
      />
      <section className="mx-auto max-w-2xl px-6 py-12" aria-label={seo.title}>
        <h2 className="font-display text-ink-900 text-3xl">{t('weddingTitle')}</h2>
        {!customer ? (
          <div className={`${NOTICE_INFO} mt-6`}>
            <p className="font-semibold">{t('weddingSignInTitle')}</p>
            <p className="mt-1">{t('signInBody')}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <RegistrationInvite>
                <Link
                  href={{ pathname: '/account/signup', query: { next } }}
                  className={PRIMARY_BUTTON}
                >
                  {tb('accountCreate')}
                </Link>
              </RegistrationInvite>
              <Link
                href={{ pathname: '/account/login', query: { next } }}
                className={SECONDARY_BUTTON}
              >
                {tb('accountSignIn')}
              </Link>
            </div>
          </div>
        ) : !customer.verified ? (
          <p className={`${NOTICE_INFO} mt-6`}>{t('verifyFirst')}</p>
        ) : (
          <WeddingRequestForm
            locale={locale as Locale}
            today={beirutDate()}
            account={{ name: customer.name, email: customer.email, phone }}
          />
        )}
      </section>
    </main>
  )
}
