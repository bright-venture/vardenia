import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { isLocale } from '@vardenia/i18n'
import config from '../../../../../payload.config'
import { Link } from '../../../../../i18n/routing'
import { formatWhen } from '../../../../../lib/booking-email'
import { afterVisitBillingEnabled } from '../../../../../lib/feature-flags'
import { BillChangeLine } from '../../../../../components/BillChangeLine'
import { ProblemReasonFields } from '../../../../../components/ProblemReasonFields'
import { reportSummary } from '../../../../../lib/visit-confirmation'

/**
 * "Report a problem" - opened from the email a guest gets after a recorded
 * visit.
 *
 * Opening it changes nothing: mail scanners open every link in a message, so the
 * email's link only shows this page, and the report is made by the button, a
 * form post to /booking/visit/report which comes back with `?done=`.
 *
 * No sign-in: the token in the address is signed for this one booking
 * (lib/attendance) and is the only permission needed.
 */

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Report a problem',
  robots: { index: false, follow: false },
}

const PRIMARY =
  'rounded-md bg-cedar-900 text-surface-base hover:bg-cedar-700 px-5 py-3 text-sm font-semibold transition-colors'
const SECONDARY =
  'border-ink-100 text-ink-900 hover:border-ink-300 border rounded-md px-5 py-3 text-sm font-semibold transition-colors'

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; token: string }>
  searchParams: Promise<{ done?: string }>
}) {
  const { locale, token } = await params
  if (!isLocale(locale) || !afterVisitBillingEnabled()) notFound()
  setRequestLocale(locale)

  const { done } = await searchParams
  const t = await getTranslations('visitReport')
  const common = await getTranslations('common')

  const payload = await getPayload({ config })
  const summary = await reportSummary(payload, token)

  const shell = (children: React.ReactNode) => (
    <main
      data-task="visit"
      className="vd-task-page mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center px-6 py-24"
    >
      <p className="text-gold-700 text-xs uppercase tracking-[0.2em]">{common('brand')}</p>
      {children}
      <div className="mt-10">
        <Link href="/directory" className={SECONDARY}>
          {t('browse')}
        </Link>
      </div>
    </main>
  )

  if (!summary) {
    return shell(
      <h1 className="font-display text-ink-900 mt-4 text-3xl leading-tight">{t('notFound')}</h1>,
    )
  }

  const when = formatWhen(summary.start, locale)
  const dollars = (value: number) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(value)
  const money = summary.amount !== null ? dollars(summary.amount) : null
  const details = (
    <>
      <p className="text-ink-500 mt-5">
        {summary.place} · {when}
      </p>
      {money ? <p className="text-ink-700 mt-2">{t('amount', { amount: money })}</p> : null}
      <BillChangeLine change={summary.billChange} money={dollars} className="mt-1" />
    </>
  )

  if (done === 'recorded' || summary.reported) {
    return shell(
      <>
        <h1 className="font-display text-ink-900 mt-4 text-3xl leading-tight md:text-4xl">
          {done === 'recorded' ? t('recorded') : t('already')}
        </h1>
        {details}
      </>,
    )
  }

  if (!summary.open || done === 'closed') {
    return shell(
      <>
        <h1 className="font-display text-ink-900 mt-4 text-3xl leading-tight">{t('closed')}</h1>
        {details}
      </>,
    )
  }

  return shell(
    <>
      <h1 className="font-display text-ink-900 mt-4 text-3xl leading-tight md:text-4xl">
        {t('title')}
      </h1>
      {details}
      <p className="text-ink-700 mt-5">{t('intro', { place: summary.place, when })}</p>
      {done === 'error' || done === 'not-found' ? (
        <p role="alert" className="text-state-danger mt-4 text-sm">
          {t('error')}
        </p>
      ) : null}
      {done === 'invalid' ? (
        <p role="alert" className="text-state-danger mt-4 text-sm">
          {t('invalid')}
        </p>
      ) : null}
      <form method="post" action="/booking/visit/report" className="mt-8">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="locale" value={locale} />
        <ProblemReasonFields fixedBill={summary.fixedBill} />
        <button type="submit" className={`${PRIMARY} mt-6`}>
          {t('button')}
        </button>
      </form>
    </>,
  )
}
