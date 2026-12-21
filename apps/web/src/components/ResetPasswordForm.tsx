'use client'

import { PasswordInput } from './account/PasswordInput'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Lock } from 'lucide-react'
import { Link } from '../i18n/routing'
import { PasswordStrength } from './ui/PasswordStrength'
import {
  ERROR_TEXT,
  FIELD_ICON,
  INPUT_ERROR,
  INPUT_ICON,
  LABEL,
  LINK,
  NOTICE_ERROR,
  NOTICE_SUCCESS,
  PRIMARY_BUTTON,
} from './formStyles'

/**
 * Choosing a password from a reset link.
 *
 * Posts to `/auth/reset` rather than Payload's `/api/customers/reset-password`,
 * because ours also marks the address verified - see that route for why a guest
 * booker is otherwise stuck forever.
 *
 * The token is held in a hidden field rather than read from the URL by this
 * component, so the page decides what counts as the token and this only submits
 * it. It never appears in a `fetch` URL, only in the body.
 */
export function ResetPasswordForm({
  token,
  endpoint = '/auth/reset',
  signInHref = '/account/login',
  forgotHref = '/account/forgot',
}: {
  token: string
  /**
   * Customers post to our own route, which also marks the address verified -
   * see /auth/reset for the guest-booker case that needs. Partners post to
   * Payload's own endpoint, because `business-users` has no verification to
   * carry and there is nothing for a route of ours to add.
   */
  endpoint?: string
  signInHref?: string
  forgotHref?: string
}) {
  const t = useTranslations('account')
  const common = useTranslations('common')
  const ids = useId()

  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [done, setDone] = useState(false)
  const successRef = useRef<HTMLDivElement>(null)
  const submitting = useRef(false)

  useEffect(() => {
    if (done) successRef.current?.focus()
  }, [done])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    submitting.current = true
    setProblem(null)
    setErrors({})
    setBusy(true)

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ token, password }),
      })

      /**
       * Two endpoints, two reply shapes.
       *
       * Ours answers `{ ok, errors: { field: message } }`. Payload's answers
       * `{ message, user }` on success and `{ errors: [{ message }] }` on
       * failure - no `ok` at all. Requiring `body.ok` therefore read every
       * successful partner reset as a failure, and treating its error array as a
       * field map put `[object Object]` under the password box.
       */
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean
        message?: string
        errors?: Record<string, string> | { message?: string }[]
      } | null

      // The status is the thing both agree on.
      if (response.ok) {
        setDone(true)
        return
      }

      // Ours: a map of field to message, rendered under the input it belongs to.
      if (body?.errors && !Array.isArray(body.errors)) {
        setErrors(body.errors)
        // Token/form errors have no visible field. Keep them discoverable above
        // the password rather than silently dropping a rejected reset.
        const otherErrors = Object.entries(body.errors)
          .filter(([field]) => field !== 'password')
          .map(([, message]) => message)
          .filter(Boolean)
        if (otherErrors.length) setProblem(otherErrors.join(' '))
        else if (!body.errors.password) setProblem(body.message ?? common('error'))
        return
      }

      // Payload's: a list, and about the token rather than about a field. An
      // expired or spent link is the overwhelmingly likely cause, so it belongs
      // at the top of the form rather than under the password box.
      const first = Array.isArray(body?.errors) ? body.errors[0]?.message : undefined
      setProblem(first ?? body?.message ?? common('error'))
    } catch {
      setProblem(common('error'))
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  if (done) {
    return (
      <div
        ref={successRef}
        tabIndex={-1}
        className={`${NOTICE_SUCCESS} focus-visible:outline-gold-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2`}
        role="status"
      >
        <p>{t('resetDone')}</p>
        <p className="mt-4">
          <Link
            href={signInHref}
            className={`${LINK} focus-visible:outline-gold-500 inline-flex min-h-11 items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2`}
          >
            {t('signIn')}
          </Link>
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={submit} aria-busy={busy} className="flex flex-col gap-5" noValidate>
      {problem ? (
        <div className={NOTICE_ERROR} role="alert">
          <p>{problem}</p>
          <Link
            href={forgotHref}
            className={`${LINK} focus-visible:outline-gold-500 mt-2 inline-flex min-h-11 items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2`}
          >
            {t('sendResetLink')}
          </Link>
        </div>
      ) : null}

      <div>
        <label className={LABEL} htmlFor={`${ids}-password`}>
          {t('newPassword')}
        </label>
        <div className="relative mt-1.5">
          <span className={FIELD_ICON} aria-hidden>
            <Lock className="size-4" strokeWidth={1.75} />
          </span>
          <PasswordInput
            allowReveal={endpoint === '/auth/reset'}
            disabled={busy && endpoint === '/auth/reset'}
            id={`${ids}-password`}
            required
            minLength={10}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={errors.password ? `${INPUT_ICON} ${INPUT_ERROR}` : INPUT_ICON}
            aria-invalid={Boolean(errors.password)}
            aria-describedby={
              errors.password
                ? `${ids}-password-hint ${ids}-password-error`
                : `${ids}-password-hint`
            }
          />
        </div>

        {errors.password ? (
          <p id={`${ids}-password-error`} role="alert" className={ERROR_TEXT}>
            {errors.password}
          </p>
        ) : null}

        {/* The other place a password is chosen, so it gets the same meter as
            sign-up. The hint it used to print is inside the meter now. */}
        <PasswordStrength value={password} className={errors.password ? 'mt-3' : 'mt-2.5'} />
        <span id={`${ids}-password-hint`} className="sr-only">
          {t('passwordHint')}
        </span>
      </div>

      <button type="submit" disabled={busy} className={PRIMARY_BUTTON}>
        {busy ? t('working') : t('setPassword')}
      </button>
    </form>
  )
}
