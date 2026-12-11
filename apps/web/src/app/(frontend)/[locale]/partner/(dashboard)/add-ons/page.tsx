import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server'
import { isLocale } from '@vardenia/i18n'
import { Link } from '../../../../../../i18n/routing'
import { currentOwner } from '../../../../../../lib/session'
import { ownerAddOns } from '../../../../../../lib/owner-addons'
import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '../../../../../../components/formStyles'

/**
 * Add-ons (brands and branches PRD, step 2, 11 December 2026): what a
 * restaurant owner's account includes, what they have used, and what they can
 * add. Per brand: the free branches used, the paid extra branches with their
 * renewal dates, and anything waiting for payment or review. Two ways to grow:
 * another branch (the Branches tab) or another restaurant (the website-only
 * form, paid and reviewed). No price is ever shown: the team gives it.
 */

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'partnerAddOns' })
  return { title: t('title'), robots: { index: false, follow: false } }
}

const STATE_CLASS = {
  live: 'text-state-success',
  'in-review': 'text-ink-500',
  'waiting-payment': 'text-state-warning',
} as const

export default async function PartnerAddOnsPage({ params }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const owner = await currentOwner()
  if (!owner) notFound()

  const [t, format, addOns] = await Promise.all([
    getTranslations('partnerAddOns'),
    getFormatter(),
    ownerAddOns(locale),
  ])
  if (!addOns) notFound()

  return (
    <section className="vd-partner-tools mt-10">
      <h2 className="font-display text-ink-900 text-2xl">{t('title')}</h2>
      <p className="text-ink-500 mt-2 text-sm">{t('intro')}</p>

      <section className="mt-8" aria-labelledby="addons-included">
        <h3
          id="addons-included"
          className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.14em]"
        >
          {t('includedTitle')}
        </h3>
        <ul className="text-ink-700 mt-3 list-disc space-y-1 ps-5 text-sm">
          <li>{t('includedBranches', { free: addOns.free })}</li>
          <li>{t('includedExtra')}</li>
          <li>{t('includedPlace')}</li>
        </ul>
      </section>

      <section className="mt-10" aria-labelledby="addons-yours">
        <h3
          id="addons-yours"
          className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.14em]"
        >
          {t('yoursTitle')}
        </h3>
        {addOns.families.length === 0 ? (
          <p className="border-ink-100 text-ink-700 mt-4 border-s-2 ps-4 text-sm">{t('none')}</p>
        ) : (
          <div className="mt-4 space-y-4">
            {addOns.families.map((family) => (
              <article key={family.key} className="border-ink-100 rounded-md border px-4 py-4">
                <h4 dir="auto" className="text-ink-900 text-base font-semibold">
                  {family.name}
                </h4>
                <p className="text-ink-700 mt-1 text-sm">
                  {t('freeUsed', { used: family.freeUsed, free: family.free })}
                  {family.extra > 0 ? ` · ${t('extraCount', { count: family.extra })}` : ''}
                </p>
                {family.branches.length > 0 ? (
                  <ul className="border-ink-100 mt-3 divide-y border-t">
                    {family.branches.map((branch) => (
                      <li
                        key={branch.id}
                        className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm"
                      >
                        <span dir="auto" className="text-ink-900 min-w-0">
                          {branch.name}
                          <span className="text-ink-500 ms-2 text-xs">
                            {branch.paid ? t('paidBranch') : t('freeBranch')}
                          </span>
                        </span>
                        <span className={`text-xs ${STATE_CLASS[branch.state]}`}>
                          {t(`state.${branch.state}`)}
                          {branch.renewsAt
                            ? ` · ${t('renews', {
                                date: format.dateTime(new Date(branch.renewsAt), {
                                  day: 'numeric',
                                  month: 'long',
                                  year: 'numeric',
                                }),
                              })}`
                            : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {family.sourceIds.length > 0 ? (
                  <p className="text-ink-500 mt-3 text-xs">
                    {family.nextIsPaid
                      ? addOns.extraOpen
                        ? t('nextPaid')
                        : t('extraClosed')
                      : t('nextFree', { left: family.free - family.freeUsed })}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        )}
        <Link href="/partner/branches" className={`${PRIMARY_BUTTON} mt-5 inline-flex`}>
          {t('addBranch')}
        </Link>
      </section>

      <section className="border-ink-100 mt-10 border-t pt-8" aria-labelledby="addons-place">
        <h3
          id="addons-place"
          className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.14em]"
        >
          {t('placeTitle')}
        </h3>
        <p className="text-ink-700 mt-3 text-sm">{t('placeText')}</p>
        <p className="text-ink-500 mt-2 text-xs">{t('placeEmail', { email: owner.email })}</p>
        <Link href="/website-listing" className={`${SECONDARY_BUTTON} mt-4 inline-flex px-4 py-2`}>
          {t('addPlace')}
        </Link>
      </section>

      <p className="text-ink-500 mt-10 text-xs">{t('costNote')}</p>
    </section>
  )
}
