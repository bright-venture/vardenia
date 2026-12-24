'use client'

import { loginReturn } from '../lib/safe-next'
import { useId, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Lock, Mail } from 'lucide-react'
import { Link, useRouter } from '../i18n/routing'
import {
  FIELD_ICON,
  HINT,
  INPUT_ICON,
  LABEL,
  LINK,
  NOTICE_ERROR,
  PRIMARY_BUTTON,
} from './formStyles'
import { markSignedIn } from '../lib/session-hint'
import { PHOTOS_NOT_NOW_KEY } from './partner/PhotosStep'

/**
 * Signing in a business owner.
 *
 * Its own form rather than the customer one with a prop, because the two differ
 * in what they must *not* offer. There is no sign-up link: accounts are created
 * by staff during onboarding, since a partner registering themselves would mean
 * solving "prove you own this restaurant", which is the verification problem
 * large directories still lose to. And there is no verification branch, because
 * the account is made by the person standing in the building.
 *
 * Posts to `/api/business-users/login`. `maxLoginAttempts` is 5 here against a
 * customer's 10, and the session is four hours rather than a week - these
 * credentials live on a phone behind a bar, not on a laptop the team controls.
 *
 * # Signing in here replaces a staff session in the same browser
 *
 * Payload issues one cookie name for every auth collection. Worth knowing before
 * it surprises somebody testing this while logged into the admin: the admin tab
 * will quietly become signed out.
 */
export function PartnerLoginForm({
  next,
  locale,
}: {
  /** Where to go after, from `?next=`; the dashboard without one. See lib/safe-next. */
  next?: string
  locale: string
}) {
  const t = useTranslations('partner')
  const common = useTranslations('common')
  const router = useRouter()
  const ids = useId()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const submitting = useRef(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    submitting.current = true
    setProblem(null)
    setBusy(true)

    try {
      const response = await fetch('/api/business-users/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email, password }),
      })

      if (response.ok) {
        markSignedIn('partner')
        // A fresh sign-in asks for missing photos again (components/partner/PhotosStep).
        try {
          window.sessionStorage.removeItem(PHOTOS_NOT_NOW_KEY)
        } catch {
          // Storage refused: nothing was stored either.
        }
        // `refresh` before `push`: the dashboard is a server component that
        // reads the session, and the router cache still holds the signed-out
        // version of it.
        router.refresh()
        router.push(loginReturn(next, locale, '/partner'))
        return
      }

      /**
       * One message for every refusal, including a locked account. Saying "this
       * account is locked" confirms the address belongs to a partner of ours,
       * which is commercial information about who we work with.
       */
      setProblem(t('signInFailed'))
    } catch {
      setProblem(common('error'))
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} aria-busy={busy} className="flex flex-col gap-5" noValidate>
      {problem ? (
        <p className={NOTICE_ERROR} role="alert">
          {problem}
        </p>
      ) : null}

      <div>
        <label className={LABEL} htmlFor={`${ids}-email`}>
          {t('email')}
        </label>
        <div className="relative mt-1.5">
          <span className={FIELD_ICON} aria-hidden>
            <Mail className="size-4" strokeWidth={1.75} />
          </span>
          <input
            id={`${ids}-email`}
            type="email"
            required
            disabled={busy}
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={INPUT_ICON}
          />
        </div>
      </div>

      <div>
        <label className={LABEL} htmlFor={`${ids}-password`}>
          {t('password')}
        </label>
        <div className="relative mt-1.5">
          <span className={FIELD_ICON} aria-hidden>
            <Lock className="size-4" strokeWidth={1.75} />
          </span>
          <input
            id={`${ids}-password`}
            type="password"
            required
            disabled={busy}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={INPUT_ICON}
          />
        </div>

        {/* A forgotten password is the only self-service route here, and it is
            also how a new partner gets in the first time. */}
        <p className="mt-2 flex justify-end">
          <Link
            href="/partner/forgot"
            className={`${LINK} inline-flex min-h-11 items-center text-xs`}
          >
            {t('forgot')}
          </Link>
        </p>
      </div>

      <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
        {busy ? t('working') : t('signIn')}
      </button>

      {/* No sign-up link, deliberately. See the note at the top. This sentence
          is the whole reason: it says accounts come from us, so somebody who
          cannot find a "create account" button knows that is on purpose rather
          than a page that failed to load. */}
      <p className={`${HINT} border-ink-100 border-t pt-5 text-center`}>{t('noSelfSignup')}</p>
    </form>
  )
}
