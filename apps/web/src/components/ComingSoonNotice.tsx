import { getTranslations } from 'next-intl/server'
import { hiddenPages } from '../lib/hidden-pages'
import { Link } from '../i18n/routing'
import { EmptyState } from './ui/EmptyState'
import { LinkArrow } from './LinkArrow'

/**
 * What a section that is not open yet shows instead of its listings or its form
 * (25 November 2026): Weddings, Getting Around and Event Staff, see core
 * COMING_SOON_CATEGORIES and EVENT_STAFF_COMING_SOON. The way on is the
 * directory, where the open sections are.
 */
export async function ComingSoonNotice({ body }: { body: 'sectionBody' | 'eventStaffBody' }) {
  const t = await getTranslations('comingSoon')
  const directory = !(await hiddenPages()).includes('directory')
  const common = await getTranslations('common')
  return (
    <section className="vd-coming-notice mx-auto max-w-4xl px-6 py-12">
      <EmptyState
        title={
          <>
            <span className="text-gold-700 mb-2 block text-xs uppercase tracking-[0.2em]">
              {t('label')}
            </span>
            {t('title')}
          </>
        }
        body={t(body)}
        action={
          <Link href={directory ? '/directory' : '/'} className="vd-button">
            {directory ? t('explore') : common('homepage')}
            <LinkArrow />
          </Link>
        }
      />
    </section>
  )
}

export async function DesktopOpeningNotice({ body }: { body: 'sectionBody' | 'eventStaffBody' }) {
  const t = await getTranslations('comingSoon')
  const directory = !(await hiddenPages()).includes('directory')
  const common = await getTranslations('common')
  return (
    <div hidden className="vd-desktop-opening">
      <strong>{t('label')}</strong>
      <p>{t(body)}</p>
      <Link href={directory ? '/directory' : '/'} className="vd-button">
        {directory ? t('explore') : common('homepage')} <LinkArrow />
      </Link>
    </div>
  )
}
