import { isLocale } from '@vardenia/i18n'
import { staffRoleForSlug } from '@vardenia/core'
import { notFound, permanentRedirect } from 'next/navigation'
import { getPathname } from '../../../../../i18n/routing'

export default async function StaffRolePage({
  params,
  searchParams,
}: {
  searchParams: Promise<{ guests?: string | string[] }>
  params: Promise<{ locale: string; role: string }>
}) {
  const { locale, role } = await params
  if (!isLocale(locale) || !staffRoleForSlug(role)) notFound()
  const path = getPathname({ locale, href: '/event-staff' })
  const { guests } = await searchParams
  const count =
    typeof guests === 'string' &&
    /^\d{1,4}$/.test(guests) &&
    Number(guests) > 0 &&
    Number(guests) <= 5000
      ? '&guests=' + guests
      : ''
  permanentRedirect(`${path}?role=${role}${count}#request`)
}
