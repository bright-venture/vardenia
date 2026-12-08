'use client'

import { useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { NOTICE_ERROR } from './formStyles'

type Result =
  | { state: 'working' }
  | { state: 'done'; amount: number; businessName: string; already: boolean }
  | { state: 'refused'; code: 'invalid' | 'not-yours' | 'stale' | 'not-awaiting' | 'error' }

const CODES = ['invalid', 'not-yours', 'stale', 'not-awaiting'] as const

/**
 * Posts the scan once when it opens and says what happened.
 *
 * The server is idempotent (a second scan answers "already"), so a double mount
 * in development or a refresh is harmless. A ref keeps one mount to one request.
 */
export function VisitConfirmer({ token }: { token: string }) {
  const t = useTranslations('visitConfirm')
  const locale = useLocale()
  const [result, setResult] = useState<Result>({ state: 'working' })
  const sent = useRef(false)
  const [report, setReport] = useState<
    'idle' | 'sending' | 'done' | 'already' | 'closed' | 'error'
  >('idle')

  useEffect(() => {
    if (sent.current) return
    sent.current = true
    void (async () => {
      try {
        const response = await fetch('/booking/visit/confirm', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ token }),
        })
        const body = (await response.json()) as {
          ok?: boolean
          code?: string
          amount?: number
          businessName?: string
          already?: boolean
        }
        if (body.ok && typeof body.amount === 'number') {
          setResult({
            state: 'done',
            amount: body.amount,
            businessName: body.businessName ?? '',
            already: body.already === true,
          })
        } else {
          const code = CODES.find((c) => c === body.code)
          setResult({ state: 'refused', code: code ?? 'error' })
        }
      } catch {
        setResult({ state: 'refused', code: 'error' })
      }
    })()
  }, [token])

  // Within 24 hours of the scan, which is true right after a fresh one. A page
  // opened again later (`already`) has no way to know, so it leaves the button to
  // the email link; the server enforces the window either way.
  const reportProblem = async () => {
    setReport('sending')
    try {
      const response = await fetch('/booking/visit/report', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      const body = (await response.json()) as { outcome?: string }
      setReport(
        body.outcome === 'recorded'
          ? 'done'
          : body.outcome === 'already'
            ? 'already'
            : body.outcome === 'closed'
              ? 'closed'
              : 'error',
      )
    } catch {
      setReport('error')
    }
  }

  if (result.state === 'working') {
    return (
      <p role="status" className="text-ink-500 mt-5">
        {t('checking')}
      </p>
    )
  }

  if (result.state === 'refused') {
    const key =
      result.code === 'not-yours'
        ? 'notYours'
        : result.code === 'not-awaiting'
          ? 'notAwaiting'
          : result.code
    return (
      <p role="alert" className={`${NOTICE_ERROR} mt-5`}>
        {t(key)}
      </p>
    )
  }

  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(
    result.amount,
  )
  return (
    <div role="status" className="mt-5">
      <h2 className="font-display text-ink-900 text-3xl leading-tight">{t('recorded')}</h2>
      <p className="text-ink-700 mt-4 text-lg">{t('amountPaid', { amount: money })}</p>
      <p className="text-ink-500 mt-1">{t('placeLine', { place: result.businessName })}</p>
      {result.already ? <p className="text-ink-500 mt-4 text-sm">{t('already')}</p> : null}
      {!result.already ? (
        <div className="mt-8">
          {report === 'idle' || report === 'sending' || report === 'error' ? (
            <>
              <button
                type="button"
                onClick={() => void reportProblem()}
                disabled={report === 'sending'}
                className="border-ink-100 text-ink-900 hover:border-ink-300 rounded-md border px-5 py-3 text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {t('reportButton')}
              </button>
              {report === 'error' ? (
                <p role="alert" className={`${NOTICE_ERROR} mt-3`}>
                  {t('reportError')}
                </p>
              ) : null}
            </>
          ) : (
            <p role="status" className="text-ink-700 text-sm">
              {t(
                report === 'done'
                  ? 'reportDone'
                  : report === 'already'
                    ? 'reportAlready'
                    : 'reportClosed',
              )}
            </p>
          )}
        </div>
      ) : null}
    </div>
  )
}
