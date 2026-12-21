'use client'
import { createContext, useContext, type ReactNode } from 'react'
import { Link } from '../i18n/routing'
import { useTranslations } from 'next-intl'

type Availability = { paused: boolean; contact: boolean; faq: boolean }
const AvailabilityContext = createContext<Availability>({ paused: false, contact: true, faq: true })
export function RegistrationProvider({
  value,
  children,
}: {
  value: Availability
  children: ReactNode
}) {
  return <AvailabilityContext.Provider value={value}>{children}</AvailabilityContext.Provider>
}

// Keep sign-in available everywhere. The server still enforces the live switch.
export function RegistrationInvite({
  children,
  silent = false,
}: {
  children: ReactNode
  silent?: boolean
}) {
  const { paused, contact, faq } = useContext(AvailabilityContext)
  if (!paused) return children
  return silent ? null : <PausedNote contact={contact} faq={faq} />
}

function PausedNote({ contact, faq }: Pick<Availability, 'contact' | 'faq'>) {
  const t = useTranslations()
  return (
    <span className="vd-registration-note text-sm">
      {t('account.signUpPaused')}{' '}
      {contact || faq ? (
        <Link className="vd-text-link" href={contact ? '/contact' : '/faq'}>
          {contact ? t('footer.contact') : t('footer.questions')}
        </Link>
      ) : null}
    </span>
  )
}
