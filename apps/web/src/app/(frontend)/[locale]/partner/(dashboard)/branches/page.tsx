import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { MAX_BRANCHES_PER_BRAND, MAX_NEW_BRANCHES_PER_DAY } from '@vardenia/core'
import { isLocale } from '@vardenia/i18n'
import { currentOwner, ownerBrandGroups } from '../../../../../../lib/session'
import { ownerEditableListings } from '../../../../../../lib/partner-listing-details'
import { BranchForm } from '../../../../../../components/partner/BranchForm'
import { ownerAddOns } from '../../../../../../lib/owner-addons'
import { placeGroups } from '../../../../../../lib/owner-place-groups'
import { Link } from '../../../../../../i18n/routing'
import { SECONDARY_BUTTON } from '../../../../../../components/formStyles'

/**
 * Where a partner sees their places by brand and adds a branch (Task 12a,
 * 21 November 2026), through `POST /partner-data/branches` (Task 9). The
 * branch is created as a draft; the team reviews and publishes it.
 *
 * Any listing with a kind of place (restaurants only until 11 December
 * 2026): a partner with none gets a sentence saying so (the tab
 * is not offered to them either, but the address still answers).
 */

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'partnerBranches' })
  return { title: t('title'), robots: { index: false, follow: false } }
}

export default async function PartnerBranchesPage({ params }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const owner = await currentOwner()
  if (!owner) notFound()

  const t = await getTranslations('partnerBranches')
  const [groups, editable, addOns] = await Promise.all([
    ownerBrandGroups(locale),
    ownerEditableListings(locale),
    ownerAddOns(locale),
  ])
  const restaurantIds = new Set(editable.filter((l) => l.restaurant).map((l) => l.id))
  // One choice per brand (11 December 2026): a branch is added to a brand,
  // never to one listing of it. The brand's main place is the copy's source
  // (the first that can have branches), and the choice carries the brand's name.
  const sources = placeGroups(groups)
    .map((group) => {
      // The oldest live listing of the brand that can have branches: the
      // brand's main place (lib/owner-addons).
      const live = new Set(addOns?.families.flatMap((f) => f.sourceIds) ?? [])
      const eligible = group.listings.filter((l) => restaurantIds.has(l.id))
      const listing = eligible.find((l) => live.has(Number(l.id))) ?? eligible[0]
      return listing ? { ...listing, name: group.title } : null
    })
    .filter((listing) => listing !== null)
    .map((listing) => ({ id: listing.id, name: listing.name }))

  return (
    <section className="partner-tools partner-branches">
      <h1>{t('title')}</h1>

      {sources.length === 0 ? (
        <p className="border-ink-100 text-ink-700 mt-4 border-s-2 ps-4 text-sm">
          {t('onlyRestaurants')}
        </p>
      ) : (
        <>
          <p className="text-ink-500 mt-2 text-sm">{t('intro')}</p>

          <a
            className="mt-2 inline-flex min-h-11 items-center text-sm underline underline-offset-4"
            href="#add-branch"
          >
            {t('addTitle')}
          </a>
          <section className="mt-4" aria-labelledby="your-listings">
            <h3
              id="your-listings"
              className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.14em]"
            >
              {t('yourListings')}
            </h3>
            {placeGroups(groups).map((group) => (
              <div key={group.listings[0]?.id ?? group.title} className="mt-4">
                {(group.listings.length !== 1 || group.listings[0]?.name !== group.title) && (
                  <p className="text-ink-900 text-sm font-semibold" dir="auto">
                    {group.title}
                  </p>
                )}
                {/* Only before the first publish: an older live place without a
                    brand gets one from the team (lib/brand-backfill). */}
                {group.pending && !group.listings[0]?.published ? (
                  <p className="text-ink-500 mt-0.5 text-xs">{t('noBrand')}</p>
                ) : null}
                <ul className="border-ink-100 mt-2 divide-y rounded-md border">
                  {group.listings.map((listing) => (
                    <li
                      key={listing.id}
                      className="text-ink-900 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm"
                    >
                      <span className="min-w-0">
                        <span dir="auto">{listing.name}</span>
                      </span>
                      {listing.published ? null : (
                        <span className="text-ink-500 text-xs">{t('notPublished')}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>

          <section className="border-ink-100 mt-10 border-t pt-8" aria-labelledby="add-branch">
            <h3
              id="add-branch"
              className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.14em]"
            >
              {t('addTitle')}
            </h3>
            <BranchForm
              sources={sources}
              locale={locale}
              limits={{ brand: MAX_BRANCHES_PER_BRAND, day: MAX_NEW_BRANCHES_PER_DAY }}
              extraOpen={addOns?.extraOpen ?? false}
            />
          </section>

          {/* A branch is the same business; a different business is a new
              place with its own brand (11 December 2026). Said here, where
              the owner would otherwise add it as a branch. */}
          <section className="border-ink-100 mt-10 border-t pt-8" aria-labelledby="other-place">
            <h3
              id="other-place"
              className="text-ink-500 font-mono text-[11px] uppercase tracking-[0.14em]"
            >
              {t('otherTitle')}
            </h3>
            <p className="text-ink-700 mt-3 max-w-prose text-sm">{t('otherText')}</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link href="/website-listing" className={`${SECONDARY_BUTTON} inline-flex px-4 py-2`}>
                {t('otherLink')}
              </Link>
              <Link href="/magazine-places" className={`${SECONDARY_BUTTON} inline-flex px-4 py-2`}>
                {t('otherMagazineLink')}
              </Link>
            </div>
          </section>
        </>
      )}
    </section>
  )
}
