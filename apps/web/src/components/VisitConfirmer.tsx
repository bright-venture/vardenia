'use client'

import { useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { BillChange } from '@vardenia/core/nightlife'
import { problemReasonsFor } from '@vardenia/core/visit-confirmation'
import { BillChangeLine } from './BillChangeLine'
import { NOTICE_ERROR } from './formStyles'
import { firstChoice, ProblemReasonFields, type ProblemChoice } from './ProblemReasonFields'

type Result =
  | { state: 'working' }
  | {
      state: 'done'
      amount: number
      businessName: string
      already: boolean
      billChange: BillChange | null
    }
  | { state: 'refused'; code: 'invalid' | 'not-yours' | 'stale' | 'not-awaiting' | 'error' }

/** This page is the scan, so "I did not come" is never one of them. */
const REASONS = problemReasonsFor({ scanned: true, fixedBill: false })

const CODES = ['invalid', 'not-yours', 'stale', 'not-awaiting'] as const

/**
 * Posts the scan once when it opens and says what happened.
 *
 * The server is idempotent (a second scan answers "already"), so a double mount
 * in development or a refresh is harmless. A ref keeps one mount to one request.
 *
 * `account` is the name (or email) of the guest signed in here. It is shown with
 * the answer: a browser may still be signed in from days ago, and the page then
 * confirmed without saying for whom (23 December 2026).
 */
export function VisitConfirmer({ token, account }: { token: string; account: string }) {
  const t = useTranslations('visitConfirm')
  const locale = useLocale()
  const [result, setResult] = useState<Result>({ state: 'working' })
  const sent = useRef(false)
  const [report, setReport] = useState<
    'idle' | 'form' | 'sending' | 'done' | 'already' | 'closed' | 'error' | 'invalid'
  >('idle')
  const [choice, setChoice] = useState<ProblemChoice>(() => firstChoice(REASONS))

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
          billChange?: BillChange | null
        }
        if (body.ok && typeof body.amount === 'number') {
          setResult({
            state: 'done',
            amount: body.amount,
            businessName: body.businessName ?? '',
            already: body.already === true,
            billChange: body.billChange ?? null,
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
    const typed = Number(choice.amount.trim().replace(',', '.'))
    if (
      choice.reason === '' ||
      (choice.reason === 'amount-differs' && !(Number.isFinite(typed) && typed > 0))
    ) {
      setReport('invalid')
      return
    }
    setReport('sending')
    try {
      const response = await fetch('/booking/visit/report', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          token,
          reason: choice.reason,
          ...(choice.reason === 'amount-differs' ? { amount: typed } : {}),
        }),
      })
      const body = (await response.json()) as { outcome?: string }
      setReport(
        body.outcome === 'recorded'
          ? 'done'
          : body.outcome === 'already'
            ? 'already'
            : body.outcome === 'closed'
              ? 'closed'
              : body.outcome === 'invalid'
                ? 'invalid'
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
      <>
        <p role="alert" className={`${NOTICE_ERROR} mt-5`}>
          {t(key)}
        </p>
        {result.code === 'not-yours' && account ? (
          <p className="text-ink-500 mt-3 text-sm [overflow-wrap:anywhere]">
            {t('signedInAs', { name: account })}
          </p>
        ) : null}
      </>
    )
  }

  const dollars = (value: number) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(value)
  return (
    <div role="status" className="mt-5">
      <h2 className="font-display text-ink-900 text-3xl leading-tight">{t('recorded')}</h2>
      <p className="text-ink-700 mt-4 text-lg">
        {t('amountPaid', { amount: dollars(result.amount) })}
      </p>
      <BillChangeLine change={result.billChange} money={dollars} className="mt-1" />
      <p className="text-ink-500 mt-1">{t('placeLine', { place: result.businessName })}</p>
      {account ? (
        <p className="text-ink-500 mt-1 text-sm [overflow-wrap:anywhere]">
          {t('confirmedAs', { name: account })}
        </p>
      ) : null}
      {result.already ? <p className="text-ink-500 mt-4 text-sm">{t('already')}</p> : null}
      {!result.already ? (
        <div className="mt-8">
          {report === 'idle' ? (
            <button
              type="button"
              onClick={() => setReport('form')}
              className="border-ink-100 text-ink-900 hover:border-ink-300 rounded-md border px-5 py-3 text-sm font-semibold transition-colors"
            >
              {t('reportButton')}
            </button>
          ) : report === 'form' ||
            report === 'sending' ||
            report === 'error' ||
            report === 'invalid' ? (
            <>
              <ProblemReasonFields reasons={REASONS} onChange={setChoice} />
              <button
                type="button"
                onClick={() => void reportProblem()}
                disabled={report === 'sending'}
                className="border-ink-100 text-ink-900 hover:border-ink-300 mt-6 rounded-md border px-5 py-3 text-sm font-semibold transition-colors disabled:opacity-60"
                data-send-report
              >
                {t('reportButton')}
              </button>
              {report === 'invalid' ? (
                <p role="alert" className={`${NOTICE_ERROR} mt-3`}>
                  {t('reportInvalid')}
                </p>
              ) : null}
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
