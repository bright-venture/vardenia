'use client'

import { RegistrationInvite } from './RegistrationInvite'
import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { Locale } from '@vardenia/i18n'
import { validStaffCount, type StaffSelection } from '../lib/staff-selection'
import { Link } from '../i18n/routing'
import { BookingReceipt } from './booking/BookingReceipt'
import {
  HINT,
  INPUT,
  LABEL,
  NOTICE_ERROR,
  NOTICE_INFO,
  PRIMARY_BUTTON,
  SECONDARY_BUTTON,
} from './formStyles'
import { EVENT_TYPES } from '../lib/staff-request-event-types'

/**
 * The Event Staff request (18 November 2026), filled in from the guest's
 * account: name and email are the account's and shown read-only, the phone
 * can be corrected. Sent to /booking/staff-request; the team answers it.
 */

export function StaffRequestForm({
  initialRole,
  initialGuests,
  locale,
  today,
  account,
}: {
  initialRole?: StaffSelection
  initialGuests: string
  locale: Locale
  today: string
  account: { name: string; email: string; phone: string; verified: boolean } | null
}) {
  const t = useTranslations('eventStaff')
  const tb = useTranslations('booking')
  const [role, setRole] = useState(initialRole)
  const [guests, setGuests] = useState(initialGuests)
  const guestError = role && guests !== '' && !validStaffCount(Number(guests))
  const staffQuery = new URLSearchParams()
  if (role) staffQuery.set('role', role)
  if (role && guests && !guestError) staffQuery.set('guests', guests)
  const next = `/event-staff${staffQuery.size ? '?' + staffQuery : ''}#request`
  const [phone, setPhone] = useState(account?.phone ?? '')
  const [eventType, setEventType] = useState<(typeof EVENT_TYPES)[number]>('wedding')
  const [eventDate, setEventDate] = useState('')
  const [startTime, setStartTime] = useState('19:00')
  const [venue, setVenue] = useState('')
  const [notes, setNotes] = useState('')
  const [signedOut, setSignedOut] = useState(false)
  const sending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ reference: string; email: string } | null>(null)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!account?.verified || !role || guestError || sending.current) return
    sending.current = true
    setBusy(true)
    setError(null)
    try {
      const response = await fetch('/booking/staff-request', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          role,
          locale,
          phone,
          eventType,
          guests: Number(guests),
          eventDate,
          startTime,
          venue,
          notes,
        }),
      })
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean
        reference?: string
        email?: string
        message?: string
        code?: string
      } | null
      if (response.ok && body?.ok && body.reference) {
        setDone({ reference: body.reference, email: body.email ?? account.email })
        return
      }
      // The session ended while the form was open (QA X4, 10 Dec 2026): say so,
      // with a way back, instead of asking the guest to check the form.
      if (body?.code === 'signed-out') {
        setSignedOut(true)
        setError(t('signedOutAgain'))
        return
      }
      if (body?.code === 'unverified') {
        setError(t('verifyFirst'))
        return
      }
      setError(body?.message ?? t('error'))
    } catch {
      setError(t('error'))
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  if (done) {
    return (
      <BookingReceipt className="mt-6">
        <p className="font-semibold">{t('doneTitle')}</p>
        <p className="mt-1">{t('doneBody', { email: done.email })}</p>
        <p className="mt-4 text-xs uppercase tracking-wider">{t('reference')}</p>
        <p className="font-mono text-2xl" dir="ltr">
          {done.reference}
        </p>
      </BookingReceipt>
    )
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-5">
      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="sr-only">{t('chooseRole')}</legend>
        {(['hostesses', 'waiters', 'both'] as const).map((choice) => (
          <label
            key={choice}
            className={`flex min-h-12 cursor-pointer items-center gap-3 border px-4 py-3 text-sm font-semibold ${role === choice ? 'border-ink-900 bg-surface-sunken' : 'border-ink-100'}`}
          >
            <input
              type="radio"
              name="staff-role"
              value={choice}
              checked={role === choice}
              onChange={() => setRole(choice)}
              className="accent-cedar-900"
            />
            {t(`role_${choice}`)}
          </label>
        ))}
      </fieldset>
      {role && (
        <label className="grid content-start gap-3">
          <span className={LABEL}>{t('guests')}</span>
          <input
            className={INPUT}
            type="number"
            required
            min={1}
            max={5000}
            value={guests}
            aria-invalid={!!guestError}
            aria-describedby={guestError ? 'guest-count-error' : undefined}
            onChange={(e) => setGuests(e.target.value)}
          />
          {guestError ? (
            <span id="guest-count-error" className="text-state-danger text-sm" role="alert">
              {t('guestRange')}
            </span>
          ) : null}
        </label>
      )}
      {!account ? (
        <div className={NOTICE_INFO}>
          <p className="font-semibold">{t('signInTitle')}</p>
          <p className="mt-1">{t('signInBody')}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href={{ pathname: '/account/login', query: { next } }} className={PRIMARY_BUTTON}>
              {tb('accountSignIn')}
            </Link>
            <RegistrationInvite>
              <Link
                href={{ pathname: '/account/signup', query: { next } }}
                className={SECONDARY_BUTTON}
              >
                {tb('accountCreate')}
              </Link>
            </RegistrationInvite>
          </div>
        </div>
      ) : !account.verified ? (
        <p className={NOTICE_INFO}>{t('verifyFirst')}</p>
      ) : role ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={LABEL}>{t('name')}</span>
              <input className={`${INPUT} mt-1`} value={account.name} readOnly disabled />
            </label>
            <label className="block">
              <span className={LABEL}>{t('email')}</span>
              <input
                className={`${INPUT} mt-1`}
                value={account.email}
                readOnly
                disabled
                dir="ltr"
              />
            </label>
          </div>
          <label className="block">
            <span className={LABEL}>{t('phone')}</span>
            <input
              className={`${INPUT} mt-1`}
              type="tel"
              dir="ltr"
              required
              minLength={7}
              maxLength={40}
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <span className={HINT}>{t('phoneHint')}</span>
          </label>

          <div>
            <label className="block">
              <span className={LABEL}>{t('eventType')}</span>
              <select
                className={`${INPUT} mt-1`}
                value={eventType}
                onChange={(e) => setEventType(e.target.value as (typeof EVENT_TYPES)[number])}
              >
                {EVENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`type_${type}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={LABEL}>{t('date')}</span>
              <input
                className={`${INPUT} mt-1`}
                type="date"
                required
                min={today}
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
              />
            </label>
            <label className="block">
              <span className={LABEL}>{t('startTime')}</span>
              <input
                className={`${INPUT} mt-1`}
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </label>
          </div>

          <label className="block">
            <span className={LABEL}>{t('venue')}</span>
            <input
              className={`${INPUT} mt-1`}
              required
              minLength={2}
              maxLength={200}
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
            />
          </label>

          <label className="block">
            <span className={LABEL}>{t('notes')}</span>
            <textarea
              className={`${INPUT} mt-1`}
              rows={4}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>

          {error ? (
            <p className={NOTICE_ERROR} role="alert">
              {error}
              {signedOut ? (
                <>
                  {' '}
                  <Link
                    href={{ pathname: '/account/login', query: { next } }}
                    className="font-semibold underline underline-offset-4"
                  >
                    {t('signInAgain')}
                  </Link>
                </>
              ) : null}
            </p>
          ) : null}

          <button type="submit" className={PRIMARY_BUTTON} disabled={busy}>
            {busy ? t('sending') : t('submit')}
          </button>

          {/* What happens after sending: the owner's terms (10 Dec 2026). No amounts. */}
          <aside
            className="border-gold-500 bg-gold-100 text-ink-900 rounded-md border-s-4 px-4 py-4 text-sm"
            aria-labelledby="staff-next-title"
          >
            <h2 id="staff-next-title" className="font-display text-ink-900 text-lg">
              {t('nextTitle')}
            </h2>
            <ol className="mt-2 list-decimal space-y-1.5 ps-5">
              <li>{t('next1')}</li>
              <li>{t('next2')}</li>
              <li>{t('next3')}</li>
              <li>{t('next4')}</li>
            </ol>
          </aside>
        </>
      ) : null}
    </form>
  )
}
