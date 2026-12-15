import { isLocale } from '@vardenia/i18n'
import { staffRoleForSlug } from '@vardenia/core'
import { notFound, permanentRedirect } from 'next/navigation'
import { getPathname } from '../../../../../i18n/routing'

export default async function StaffRolePage({
  params,
}: {
  params: Promise<{ locale: string; role: string }>
}) {
  const { locale, role } = await params
  if (!isLocale(locale) || !staffRoleForSlug(role)) notFound()
  const path = getPathname({ locale, href: '/event-staff' })
  permanentRedirect(`${path}?role=${role}#request`)
}
