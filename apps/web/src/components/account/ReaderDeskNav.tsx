import { BookOpen, CalendarDays, Heart, UserRound } from 'lucide-react'
import { Link } from '../../i18n/routing'
import { SignOutButton } from '../SignOutButton'

const destinations = [
  { href: '/account', label: 'navBookings', icon: CalendarDays },
  { href: '/account/saved', label: 'navSaved', icon: Heart },
  { href: '/account/passport', label: 'navPassport', icon: BookOpen },
  { href: '/account?view=details', label: 'navProfile', icon: UserRound },
] as const

export function ReaderDeskNav({
  current,
  t,
  name,
}: {
  current: (typeof destinations)[number]['href']
  t: (key: (typeof destinations)[number]['label'] | 'title') => string
  name: string
}) {
  return (
    <header className="reader-header">
      <div className="reader-id">
        <div>
          <p>{t('title')}</p>
          <bdi>{name}</bdi>
        </div>
        <SignOutButton />
      </div>
      <nav className="reader-nav" aria-label={t('title')}>
        {destinations.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={href === current ? 'page' : undefined}>
            <Icon size={19} strokeWidth={1.6} aria-hidden />
            {t(label)}
          </Link>
        ))}
      </nav>
    </header>
  )
}
