'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from '../i18n/routing'
import { ERROR_TEXT } from './formStyles'

/**
 * "Cancel request" on the guest's account page, for an Event Staff request the
 * team has not settled yet (10 December 2026, docs/EVENT-STAFF-PRD.md D2).
 * Asks once before sending, because it cannot be undone online: the guest
 * would have to send a new request.
 */
export function StaffRequestCancel({ reference }: { reference: string }) {
  const t = useTranslations('eventStaff')
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  // The team settled it while this page was open (QA C10): trying again cannot work.
  const [tooLate, setTooLate] = useState(false)

  async function cancel() {
    setBusy(true)
    setFailed(false)
    try {
      const response = await fetch('/booking/staff-request/cancel', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ reference }),
      })
      if (response.status === 409) {
        setAsking(false)
        setTooLate(true)
        return
      }
      if (!response.ok) {
        setFailed(true)
        return
      }
      setAsking(false)
      router.refresh()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const link =
    'text-ink-700 hover:text-ink-900 min-h-[44px] text-sm underline underline-offset-4 disabled:opacity-50'

  if (tooLate) {
    return (
      <div className="w-full" data-staff-cancel={reference}>
        <p className={ERROR_TEXT} role="alert">
          {t('cancelTooLate')}
        </p>
      </div>
    )
  }

  return (
    <div className="w-full" data-staff-cancel={reference}>
      {asking ? (
        <div className="flex flex-wrap items-center gap-x-4" role="group">
          <span className="text-ink-900 text-sm">{t('cancelAsk')}</span>
          <button type="button" className={link} disabled={busy} onClick={() => void cancel()}>
            {busy ? t('cancelling') : t('cancelYes')}
          </button>
          <button type="button" className={link} disabled={busy} onClick={() => setAsking(false)}>
            {t('cancelKeep')}
          </button>
        </div>
      ) : (
        <button type="button" className={link} onClick={() => setAsking(true)}>
          {t('cancelRequest')}
        </button>
      )}
      {failed ? (
        <p className={ERROR_TEXT} role="alert">
          {t('cancelFailed')}
        </p>
      ) : null}
    </div>
  )
}
