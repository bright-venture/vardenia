'use client'

import { useEffect, useId, useState, useSyncExternalStore } from 'react'
import { useTranslations } from 'next-intl'
import type { Locale } from '@vardenia/i18n'
import { sessionAudience } from '../lib/session-hint'
import { reportClientError } from '../lib/report-client'
import {
  ERROR_TEXT,
  INPUT,
  LABEL,
  NOTICE_ERROR,
  NOTICE_SUCCESS,
  PRIMARY_BUTTON,
} from './formStyles'

/**
 * Leave a review. Shown under a listing's reviews.
 *
 * Like the booking form, the listing page is prerendered and cannot know who is
 * reading it (making it dynamic would undo the cache, and a per-guest answer must
 * never be baked into a shared page). So the resting state comes from the
 * `vd_session` hint cookie, and a signed-in reader's eligibility - a completed
 * booking here, not already reviewed - is asked of /reviews/eligibility after the
 * page loads (restaurant booking Task 12, N3). The form shows only on a yes;
 * while asking, or if the answer cannot be had, nothing shows. /reviews still
 * decides on submit, so a stale or forged answer buys nothing. Refusals come
 * back as a `code` this maps to a message, so "you have not booked here" and
 * "you already reviewed this" read as the different things they are.
 */

const subscribeToSession = (onChange: () => void) => {
  document.addEventListener('visibilitychange', onChange)
  window.addEventListener('focus', onChange)
  return () => {
    document.removeEventListener('visibilitychange', onChange)
    window.removeEventListener('focus', onChange)
  }
}

export function ReviewForm({ businessId, locale }: { businessId: number; locale: Locale }) {
  const t = useTranslations('review')
  const common = useTranslations('common')
  const ids = useId()

  const [rating, setRating] = useState(0)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ratingError, setRatingError] = useState(false)

  const audience = useSyncExternalStore(subscribeToSession, sessionAudience, () => null)
  const signedIn = audience === 'customer'

  // What /reviews/eligibility said: unknown until asked, then yes, no (no form),
  // or already (reviewed, a line instead of the form).
  const [eligibility, setEligibility] = useState<'unknown' | 'yes' | 'no' | 'already'>('unknown')

  useEffect(() => {
    // Signed out renders nothing below whatever was last answered.
    if (!signedIn) return
    let current = true
    ;(async () => {
      try {
        const response = await fetch(`/reviews/eligibility?business=${businessId}`, {
          credentials: 'same-origin',
        })
        const answer = (await response.json().catch(() => null)) as {
          eligible?: boolean
          code?: string
        } | null
        // 401/403: the hint was stale or the session is not a customer's; the
        // header corrects itself, the form simply does not show.
        // Only a body that is not our JSON (a platform or proxy page) is new to
        // Sentry; the route reports its own failures.
        if (response.status >= 500 && typeof answer?.code !== 'string') {
          reportClientError(
            new Error(`review eligibility check answered ${response.status}`),
            'review.form',
          )
        }
        if (!current) return
        setEligibility(
          answer?.eligible === true
            ? 'yes'
            : answer?.code === 'already-reviewed'
              ? 'already'
              : 'no',
        )
      } catch {
        // A dropped connection is not a bug; no form, nothing to report.
        if (current) setEligibility('no')
      }
    })()
    return () => {
      current = false
    }
  }, [signedIn, businessId])

  const messageFor = (code: string | undefined): string => {
    switch (code) {
      case 'not-eligible':
        return t('notEligible')
      case 'already-reviewed':
        return t('alreadyReviewed')
      case 'unverified':
        return t('unverified')
      default:
        return common('error')
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setRatingError(false)

    if (rating < 1) {
      setRatingError(true)
      return
    }

    setBusy(true)
    try {
      const response = await fetch('/reviews', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          business: businessId,
          rating,
          ...(title.trim() ? { title } : {}),
          body,
          locale,
        }),
      })

      if (response.status === 201) {
        setDone(true)
        return
      }

      const payload = (await response.json().catch(() => null)) as { code?: string } | null
      // A refusal (403/404/409) is an answer; a 5xx is a bug and is reported.
      // The route already reported a failure in our JSON shape; report only a
      // reply that is not (a platform or proxy error page).
      if (response.status >= 500 && typeof payload?.code !== 'string') {
        reportClientError(new Error(`review request answered ${response.status}`), 'review.form')
      }
      setError(messageFor(payload?.code))
    } catch (failure) {
      reportClientError(failure, 'review.form')
      setError(common('error'))
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <div className={`${NOTICE_SUCCESS} mt-6`} role="status">
        <p className="font-semibold">{t('successTitle')}</p>
        <p className="mt-2">{t('successBody')}</p>
      </div>
    )
  }

  // Signed out: nothing (designer, 1 Dec 2026). The "Sign in to review a place
  // you have booked" box is gone; the form shows once a guest is signed in.
  if (!signedIn) return null
  if (eligibility === 'already') {
    return <p className="text-ink-500 mt-6 text-sm">{t('alreadyReviewed')}</p>
  }
  if (eligibility !== 'yes') return null

  return (
    <form onSubmit={submit} className="mt-6 flex flex-col gap-4" noValidate>
      <p className="text-ink-900 font-medium">{t('write')}</p>

      {error ? (
        <p className={NOTICE_ERROR} role="alert">
          {error}
        </p>
      ) : null}

      <div>
        <span className={LABEL}>{t('yourRating')}</span>
        <div className="mt-1.5 flex gap-1" role="radiogroup" aria-label={t('yourRating')}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={String(n)}
              onClick={() => {
                setRating(n)
                setRatingError(false)
              }}
              className={`text-2xl leading-none ${n <= rating ? 'text-gold-500' : 'text-ink-100'}`}
            >
              {n <= rating ? '★' : '☆'}
            </button>
          ))}
        </div>
        {ratingError ? <p className={ERROR_TEXT}>{t('yourRating')}</p> : null}
      </div>

      <div>
        <label className={LABEL} htmlFor={`${ids}-title`}>
          {t('titleLabel')}
        </label>
        <input
          id={`${ids}-title`}
          type="text"
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={`mt-1.5 ${INPUT}`}
        />
      </div>

      <div>
        <label className={LABEL} htmlFor={`${ids}-body`}>
          {t('bodyLabel')}
        </label>
        <textarea
          id={`${ids}-body`}
          required
          rows={4}
          maxLength={2000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className={`mt-1.5 ${INPUT}`}
        />
      </div>

      <button type="submit" disabled={busy} className={`${PRIMARY_BUTTON} self-start`}>
        {busy ? t('submitting') : t('submit')}
      </button>
    </form>
  )
}
