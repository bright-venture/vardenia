import { AccountEmptyState } from '../../../../../../components/account/AccountEmptyState'
import { placeIds, placeListings } from '../../../../../../lib/partner-place'
import { PageHero } from '../../../../../../components/editorial/PageHero'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { statementReadyOn } from '@vardenia/core'
import { isLocale } from '@vardenia/i18n'
import { Link, redirect } from '../../../../../../i18n/routing'
import { currentOwner } from '../../../../../../lib/session'
import { bookingTabs } from '../../../../../../lib/partner-tabs'
import { ownerHasStatements, ownerStatements } from '../../../../../../lib/owner-statements'
import { beirutCalendarDayLabel } from '../../../../../../lib/beirut'
import { ownerMonthSoFar } from '../../../../../../lib/owner-month'
import { STATE_KEY, dayLabel, money, monthLabel } from '../../../../../../lib/statement-format'

/**
 * A partner's monthly booking-fee statements, newest first.
 *
 * Only sent and paid statements appear; a draft is the team's working copy.
 * Each row leads to the statement itself, where the lines are and where one can
 * be questioned. Dynamic and noindex, like the rest of the dashboard.
 */

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'partner' })
  return { title: t('tabStatements'), robots: { index: false, follow: false } }
}

export default async function PartnerStatementsPage({ params }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const t = await getTranslations('partner')
  const owner = await currentOwner()

  if (!owner) {
    return (
      <main data-gate="statements" className="vd-account-gate">
        <PageHero title={t('title')} intro={t('signInToSee')} place={5} locale={locale}>
          <Link href="/partner/login" className="vd-button">
            {t('signIn')} <span aria-hidden>↗</span>
          </Link>
        </PageHero>
      </main>
    )
  }

  // No Statements tab (a place that cannot book and never had a statement,
  // lib/partner-tabs): the dashboard opens on the Business profile instead.
  const hasStatements = await ownerHasStatements(await placeIds())
  if (!bookingTabs(await placeListings(), { hasStatements }).statements) {
    redirect({ href: '/partner/listing', locale })
  }

  // The chosen place only (lib/partner-place), for an owner with several.
  const places = await placeIds()
  const [statements, month] = await Promise.all([ownerStatements(places), ownerMonthSoFar(places)])

  return (
    <>
      <h1>{t('tabStatements')}</h1>
      <p className="text-ink-700 mt-8 max-w-prose text-sm leading-relaxed">
        {t('statementsIntro')}
      </p>

      {month ? (
        <section aria-labelledby="month-so-far" className="mt-8" data-section="month-so-far">
          <h3 id="month-so-far" className="text-ink-900 text-base font-medium">
            {t('monthSoFarTitle', { month: monthLabel(month.period, locale) })}
          </h3>
          <p className="text-ink-700 mt-2 max-w-prose text-sm leading-relaxed">
            {t('monthSoFarNote', {
              date: beirutCalendarDayLabel(statementReadyOn(month.period), locale),
            })}
          </p>
          {month.awaitingAmount > 0 ? (
            <p className="text-ink-700 mt-2 max-w-prose text-sm leading-relaxed">
              {t('monthSoFarAwaiting', { count: month.awaitingAmount })}
            </p>
          ) : null}
          {month.lines.length === 0 ? (
            <p className="text-ink-500 mt-4 text-sm">{t('monthSoFarEmpty')}</p>
          ) : (
            <div
              className="border-ink-100 focus-visible:outline-gold-500 mt-4 overflow-x-auto rounded-md border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              role="region"
              aria-labelledby="month-so-far"
              tabIndex={0}
            >
              <table className="partner-ledger w-full min-w-[32rem] text-sm">
                <caption className="sr-only">
                  {t('monthSoFarTitle', { month: monthLabel(month.period, locale) })}
                </caption>
                <thead>
                  <tr className="border-ink-100 text-ink-500 border-b text-start text-xs uppercase tracking-wider">
                    <th scope="col" className="px-4 py-3 text-start font-medium">
                      {t('monthSoFarDate')}
                    </th>
                    <th scope="col" className="px-4 py-3 text-start font-medium">
                      {t('monthSoFarBooking')}
                    </th>
                    <th scope="col" className="px-4 py-3 text-start font-medium">
                      {t('monthSoFarGuest')}
                    </th>
                    <th scope="col" className="px-4 py-3 text-end font-medium">
                      {t('monthSoFarBill')}
                    </th>
                    <th scope="col" className="px-4 py-3 text-end font-medium">
                      {t('monthSoFarCommission')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {month.lines.map((line) => (
                    <tr key={line.id} className="border-ink-100 border-b">
                      <td
                        data-label={t('monthSoFarDate')}
                        className="text-ink-700 whitespace-nowrap px-4 py-3"
                      >
                        {beirutCalendarDayLabel(line.day, locale)}
                      </td>
                      <td
                        data-label={t('monthSoFarBooking')}
                        className="text-ink-700 px-4 py-3 font-mono text-xs"
                      >
                        {line.reference}
                      </td>
                      <td data-label={t('monthSoFarGuest')} className="text-ink-700 px-4 py-3">
                        {line.guest}
                      </td>
                      <td
                        data-label={t('monthSoFarBill')}
                        className="text-ink-900 whitespace-nowrap px-4 py-3 text-end"
                      >
                        {money(line.base, locale)}
                      </td>
                      <td
                        data-label={t('monthSoFarCommission')}
                        className="text-ink-900 whitespace-nowrap px-4 py-3 text-end"
                      >
                        {money(line.amount, locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4} className="text-ink-700 px-4 py-3 text-end font-medium">
                      {t('monthSoFarTotal')}
                    </td>
                    <td className="text-ink-900 whitespace-nowrap px-4 py-3 text-end font-medium">
                      {money(month.total, locale)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {statements.length === 0 ? (
        <AccountEmptyState kind="statements" message={t('statementsNone')} />
      ) : (
        <div
          className="border-ink-100 focus-visible:outline-gold-500 mt-8 overflow-x-auto rounded-md border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          role="region"
          aria-label={t('tabStatements')}
          tabIndex={0}
        >
          <table className="partner-ledger w-full min-w-[36rem] text-sm">
            <caption className="sr-only">{t('tabStatements')}</caption>
            <thead>
              <tr className="border-ink-100 text-ink-500 border-b text-start text-xs uppercase tracking-wider">
                <th scope="col" className="px-4 py-3 text-start font-medium">
                  {t('statementMonth')}
                </th>
                <th scope="col" className="px-4 py-3 text-start font-medium">
                  {t('statementNumber')}
                </th>
                <th scope="col" className="px-4 py-3 text-end font-medium">
                  {t('statementTotal')}
                </th>
                <th scope="col" className="px-4 py-3 text-start font-medium">
                  {t('statementDue')}
                </th>
              </tr>
            </thead>
            <tbody>
              {statements.map((statement) => (
                <tr key={statement.id} className="border-ink-100 border-b">
                  <td data-label={t('statementMonth')} className="px-4 py-4">
                    <Link
                      href={`/partner/statements/${statement.id}`}
                      className="text-ink-900 hover:text-gold-700 underline underline-offset-4"
                    >
                      {monthLabel(statement.period, locale)}
                    </Link>
                    {statement.venue ? (
                      <span className="text-ink-500 block text-xs">{statement.venue}</span>
                    ) : null}
                  </td>
                  <td
                    data-label={t('statementNumber')}
                    className="text-ink-700 px-4 py-4 font-mono text-xs"
                  >
                    {statement.number}
                  </td>
                  <td
                    data-label={t('statementTotal')}
                    className="text-ink-900 whitespace-nowrap px-4 py-4 text-end"
                  >
                    {money(statement.total, locale)}
                  </td>
                  <td data-label={t('statementDue')} className="px-4 py-4">
                    {statement.state === 'draft' ? null : (
                      <span
                        className={
                          statement.state === 'overdue' ? 'text-state-danger' : 'text-ink-700'
                        }
                      >
                        {t(STATE_KEY[statement.state])}
                      </span>
                    )}
                    {statement.state === 'open' || statement.state === 'overdue' ? (
                      <span className="text-ink-500 block text-xs">
                        {statement.dueAt ? dayLabel(statement.dueAt, locale) : ''}
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
