import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { isLocale } from '@vardenia/i18n'
import { Link, redirect } from '../../../../../i18n/routing'
import { VisitConfirmer } from '../../../../../components/VisitConfirmer'
import { currentCustomer } from '../../../../../lib/session'
import { afterVisitBillingEnabled } from '../../../../../lib/feature-flags'

/**
 * The page the owner's QR code opens.
 *
 * Opening it changes nothing by itself for a signed-out visitor or a link
 * preview: they are sent to sign in, then back here. Signed in, the page
 * records the visit (VisitConfirmer posts once) and shows the amount. Who may
 * scan is decided by the server, not by this page.
 */

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Confirm your visit',
  robots: { index: false, follow: false },
}

export default async function ConfirmPage({
  params,
}: {
  params: Promise<{ locale: string; token: string }>
}) {
  const { locale, token } = await params
  if (!isLocale(locale) || !afterVisitBillingEnabled()) notFound()
  setRequestLocale(locale)

  const customer = await currentCustomer()
  if (!customer) {
    redirect({
      href: { pathname: '/account/login', query: { next: `/confirm/${token}` } },
      locale,
    })
  }

  const t = await getTranslations('visitConfirm')
  const common = await getTranslations('common')

  return (
    <main
      data-task="visit"
      className="vd-task-page mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center px-6 py-24"
    >
      <p className="text-gold-700 text-xs uppercase tracking-[0.2em]">{common('brand')}</p>
      <h1 className="font-display text-ink-900 mt-4 text-3xl leading-tight md:text-4xl">
        {t('title')}
      </h1>
      <VisitConfirmer token={token} account={customer?.name.trim() || customer?.email || ''} />
      <div className="mt-10">
        <Link
          href="/directory"
          className="border-ink-100 text-ink-900 hover:border-ink-300 rounded-md border px-5 py-3 text-sm font-semibold transition-colors"
        >
          {t('browse')}
        </Link>
      </div>
    </main>
  )
}
