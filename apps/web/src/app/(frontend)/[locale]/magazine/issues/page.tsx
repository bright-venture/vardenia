import { isLocale } from '@vardenia/i18n'
import { notFound, permanentRedirect } from 'next/navigation'
import { getPathname } from '../../../../../i18n/routing'
import { notFoundIfHidden } from '../../../../../lib/hidden-pages'

export default async function IssuesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  await notFoundIfHidden('magazine-issues')
  permanentRedirect(getPathname({ locale, href: '/magazine' }) + '#archive')
}
