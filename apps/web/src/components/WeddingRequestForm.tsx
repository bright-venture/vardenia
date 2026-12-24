'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import type { Locale } from '@vardenia/i18n'
import { Link } from '../i18n/routing'
import { BookingReceipt } from './booking/BookingReceipt'
import { HINT, INPUT, LABEL, NOTICE_ERROR, PRIMARY_BUTTON } from './formStyles'
import { WEDDING_ROLE } from '../lib/staff-request-roles'

/**
 * The Weddings request (14 December 2026): a wedding planner, arranged by the
 * Vardenia team, asked for like Event Staff (StaffRequestForm). Name and email
 * are the account's and shown read-only; the phone can be corrected. Sent to
 * /booking/staff-request as a wedding planner request.
 */

export function WeddingRequestForm({
  locale,
  today,
  account,
}: {
  locale: Locale
  today: string
  account: { name: string; email: string; phone: string }
}) {
  const t = useTranslations('eventStaff')
  const [phone, setPhone] = useState(account.phone)
  const [brideName, setBrideName] = useState('')
  const [groomName, setGroomName] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [guests, setGuests] = useState(150)
  const [budget, setBudget] = useState('')
  const [venue, setVenue] = useState('')
  const [notes, setNotes] = useState('')
  const [signedOut, setSignedOut] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ reference: string; email: string } | null>(null)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const response = await fetch('/booking/staff-request', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          role: WEDDING_ROLE,
          locale,
          phone,
          brideName,
          groomName,
          eventDate,
          guests,
          budget,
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
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={LABEL}>{t('name')}</span>
          <input className={`${INPUT} mt-1`} value={account.name} readOnly disabled />
        </label>
        <label className="block">
          <span className={LABEL}>{t('email')}</span>
          <input className={`${INPUT} mt-1`} value={account.email} readOnly disabled dir="ltr" />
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

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={LABEL}>{t('brideName')}</span>
          <input
            className={`${INPUT} mt-1`}
            dir="auto"
            required
            minLength={2}
            maxLength={100}
            value={brideName}
            onChange={(e) => setBrideName(e.target.value)}
          />
        </label>
        <label className="block">
          <span className={LABEL}>{t('groomName')}</span>
          <input
            className={`${INPUT} mt-1`}
            dir="auto"
            required
            minLength={2}
            maxLength={100}
            value={groomName}
            onChange={(e) => setGroomName(e.target.value)}
          />
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={LABEL}>{t('weddingDate')}</span>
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
          <span className={LABEL}>{t('weddingGuests')}</span>
          <input
            className={`${INPUT} mt-1`}
            type="number"
            required
            min={1}
            max={5000}
            value={guests}
            onChange={(e) => setGuests(Number(e.target.value))}
          />
        </label>
      </div>

      <label className="block">
        <span className={LABEL}>{t('budget')}</span>
        <input
          className={`${INPUT} mt-1`}
          dir="auto"
          required
          maxLength={60}
          inputMode="text"
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
        />
        <span className={HINT}>{t('budgetHint')}</span>
      </label>

      <label className="block">
        <span className={LABEL}>{t('weddingLocation')}</span>
        <input
          className={`${INPUT} mt-1`}
          dir="auto"
          required
          minLength={2}
          maxLength={200}
          value={venue}
          onChange={(e) => setVenue(e.target.value)}
        />
        <span className={HINT}>{t('weddingLocationHint')}</span>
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
                href={{ pathname: '/account/login', query: { next: '/weddings' } }}
                className="font-semibold underline underline-offset-4"
              >
                {t('signInAgain')}
              </Link>
            </>
          ) : null}
        </p>
      ) : null}

      <button type="submit" className={PRIMARY_BUTTON} disabled={busy}>
        {busy ? t('sending') : t('weddingSubmit')}
      </button>

      {/* What happens after sending: the same terms as Event Staff (14 Dec 2026). No amounts. */}
      <aside
        className="border-gold-500 bg-gold-100 text-ink-900 rounded-md border-s-4 px-4 py-4 text-sm"
        aria-labelledby="wedding-next-title"
      >
        <h2 id="wedding-next-title" className="font-display text-ink-900 text-lg">
          {t('nextTitle')}
        </h2>
        <ol className="mt-2 list-decimal space-y-1.5 ps-5">
          <li>{t('weddingNext1')}</li>
          <li>{t('next2')}</li>
          <li>{t('next3')}</li>
          <li>{t('next4')}</li>
        </ol>
      </aside>
    </form>
  )
}
