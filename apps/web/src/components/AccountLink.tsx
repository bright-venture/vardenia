'use client'

import { RegistrationInvite } from './RegistrationInvite'
import { useSyncExternalStore } from 'react'
import { useTranslations } from 'next-intl'
import { CircleUserRound } from 'lucide-react'
import { LinkArrow } from './LinkArrow'
import { Link } from '../i18n/routing'
import { SESSION_HINT_CHANGE, sessionAudience } from '../lib/session-hint'

/**
 * "Sign in" and "Sign up" to a visitor, "Your account" to a customer.
 *
 * The header used to say "Your account" to everybody, which reads as though the
 * site assumes you already have one. Every other site offers a way in before it
 * offers a way back.
 *
 * # A client component so the pages stay static
 *
 * Deciding this on the server means reading the session, and reading the session
 * makes every page dynamic - see lib/session-hint. Instead the label is chosen
 * in the browser from a cookie that says only whether a session exists, so the
 * whole site is still prerendered.
 *
 * # Signed out is the initial state on purpose
 *
 * The server has no way to know, so it renders the signed-out links and the
 * browser corrects them. Most people arriving from a printed code or a search
 * result have no account, so the common case is right with nothing to correct.
 *
 * # `useSyncExternalStore` rather than an effect
 *
 * A cookie is external state, which is exactly what this hook is for - and
 * reading it in an effect is a cascading render the React compiler refuses to
 * build. It also buys something real: subscribing to `visibilitychange` means
 * signing out in one tab fixes the header in the others when they are looked at
 * again, instead of offering an account that is no longer there.
 */

const subscribe = (onChange: () => void) => {
  document.addEventListener(SESSION_HINT_CHANGE, onChange)
  document.addEventListener('visibilitychange', onChange)
  window.addEventListener('focus', onChange)
  return () => {
    document.removeEventListener(SESSION_HINT_CHANGE, onChange)
    document.removeEventListener('visibilitychange', onChange)
    window.removeEventListener('focus', onChange)
  }
}

export function AccountLink() {
  const t = useTranslations()

  // Third argument is the server snapshot: nothing is known there, so the
  // signed-out links are what gets prerendered.
  const audience = useSyncExternalStore(subscribe, sessionAudience, () => null)

  if (audience === 'customer') {
    return (
      <Link href="/account" className="text-ink-700 hover:text-ink-900 transition-colors">
        {t('account.title')}
      </Link>
    )
  }

  /**
   * A partner is signed in, but not to anything at /account - their bookings
   * live at /partner. Sending them to the customer page would show them a sign
   * in prompt while they hold a valid session, which is the contradiction this
   * whole component exists to avoid.
   */
  if (audience === 'partner') {
    return (
      <Link href="/partner" className="text-ink-700 hover:text-ink-900 transition-colors">
        {/* One label in every language and on phones too (15 December 2026): it
            said "Your bookings" except in English on a computer, which is wrong
            for a cafe or a gym that never takes bookings. */}
        {t('account.partnerDashboard')}
      </Link>
    )
  }

  return <SignedOutLinks />
}

/**
 * The phone header's account button (10 November 2026, after the pattern of the
 * big booking sites): a person in a circle beside the menu, so a way in is one
 * tap away without opening the menu. It goes where AccountLink would, and
 * names that place for a screen reader. A signed-in reader sees a small gold
 * dot on it, the one sign the header gives that it knows them.
 */
export function AccountIconLink() {
  const t = useTranslations()
  const audience = useSyncExternalStore(subscribe, sessionAudience, () => null)
  const target =
    audience === 'customer'
      ? { href: '/account', label: t('account.title') }
      : audience === 'partner'
        ? { href: '/partner', label: t('account.partnerDashboard') }
        : { href: '/account/login', label: t('account.signIn') }
  return (
    // Words, not a person icon (designer, 1 Dec 2026): "Sign in", underlined.
    <Link href={target.href} className="vd-header-account" data-text>
      <span>{target.label}</span>
      {audience ? <span className="vd-header-account-dot" aria-hidden /> : null}
    </Link>
  )
}

/**
 * The account part of the phone menu's foot (10 November 2026). Signed out:
 * Sign in and Create an account as two equal buttons, the second solid.
 * Signed in: one row to the account or the partner pages, drawn like the
 * Saved places and Language rows above it. Styled in home-finish.css.
 */
export function AccountSheetLinks() {
  const t = useTranslations()
  const audience = useSyncExternalStore(subscribe, sessionAudience, () => null)

  if (audience) {
    const target =
      audience === 'customer'
        ? { href: '/account', label: t('account.title') }
        : { href: '/partner', label: t('account.partnerDashboard') }
    return (
      <Link href={target.href} className="vd-sheet-row">
        <CircleUserRound aria-hidden className="size-[18px] shrink-0" strokeWidth={1.5} />
        <span className="vd-sheet-row-label">{target.label}</span>
        <LinkArrow />
      </Link>
    )
  }

  return (
    <div className="vd-sheet-account">
      <Link href="/account/login" className="vd-sheet-button">
        {t('account.signIn')}
      </Link>
      <RegistrationInvite silent>
        <Link href="/account/signup" className="vd-sheet-button vd-sheet-button-solid">
          {t('account.signUp')}
        </Link>
      </RegistrationInvite>
    </div>
  )
}

function SignedOutLinks() {
  const t = useTranslations()
  return (
    <span className="flex items-center gap-3">
      <Link href="/account/login" className="text-ink-700 hover:text-ink-900 transition-colors">
        {t('account.signIn')}
      </Link>
      {/* The one deliberately solid control in the header. Opening an account is
          the only thing here we are asking a reader to do, rather than offering. */}
      <RegistrationInvite silent>
        <Link
          href="/account/signup"
          className="bg-cedar-900 text-surface-base rounded-md px-4 py-2 text-sm transition-opacity hover:opacity-90"
        >
          {t('account.signUp')}
        </Link>
      </RegistrationInvite>
    </span>
  )
}
