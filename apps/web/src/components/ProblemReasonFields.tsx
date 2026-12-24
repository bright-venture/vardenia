'use client'

import { useId, useState } from 'react'
import { useTranslations } from 'next-intl'
import { PROBLEM_REASONS, type ProblemReason } from '@vardenia/core/visit-confirmation'
import { HINT, INPUT, LABEL } from './formStyles'

/**
 * "What is the problem?" for a guest reporting a visit (18 December 2026): a
 * dropdown with two reasons, and, for "the amount differs", the amount they
 * paid. Used on the report page (a plain form post) and on the scan screen
 * (JSON), so the fields carry names for the first and report their value for
 * the second.
 *
 * `reasons`: what this visit may be reported for (core problemReasonsFor). A
 * guest who scanned has only the amount, so that is chosen for them and its field
 * is open at once. "Did not come" is never chosen for anybody.
 */
export interface ProblemChoice {
  reason: '' | ProblemReason
  amount: string
}

const onlyAmount = (reasons: readonly ProblemReason[]) =>
  reasons.length === 1 && reasons[0] === 'amount-differs'

/** What the fields open on. */
export const firstChoice = (reasons: readonly ProblemReason[]): ProblemChoice => ({
  reason: onlyAmount(reasons) ? 'amount-differs' : '',
  amount: '',
})

export function ProblemReasonFields({
  reasons = PROBLEM_REASONS,
  onChange,
}: {
  reasons?: readonly ProblemReason[]
  onChange?: (choice: ProblemChoice) => void
}) {
  const t = useTranslations('problemReason')
  const id = useId()
  const [choice, setChoice] = useState<ProblemChoice>(() => firstChoice(reasons))
  const update = (next: ProblemChoice) => {
    setChoice(next)
    onChange?.(next)
  }

  return (
    <div className="mt-6 space-y-4">
      <div>
        <label htmlFor={`${id}-reason`} className={LABEL}>
          {t('reasonLabel')}
        </label>
        <select
          id={`${id}-reason`}
          name="reason"
          required
          value={choice.reason}
          onChange={(event) =>
            update({
              reason: event.target.value as ProblemChoice['reason'],
              amount: event.target.value === 'amount-differs' ? choice.amount : '',
            })
          }
          className={`${INPUT} mt-1.5`}
        >
          {onlyAmount(reasons) ? null : <option value="">{t('choose')}</option>}
          {reasons.map((reason) => (
            <option key={reason} value={reason}>
              {t(reason === 'did-not-come' ? 'didNotCome' : 'amountDiffers')}
            </option>
          ))}
        </select>
      </div>
      {choice.reason === 'amount-differs' ? (
        <div>
          <label htmlFor={`${id}-amount`} className={LABEL}>
            {t('amountLabel')}
          </label>
          <input
            id={`${id}-amount`}
            name="amount"
            dir="ltr"
            type="text"
            inputMode="decimal"
            required
            pattern="[0-9]+([.,][0-9]{1,2})?"
            value={choice.amount}
            onChange={(event) => update({ reason: choice.reason, amount: event.target.value })}
            className={`${INPUT} mt-1.5`}
            aria-describedby={`${id}-amount-hint`}
          />
          <p id={`${id}-amount-hint`} className={HINT}>
            {t('amountHint')}
          </p>
        </div>
      ) : null}
    </div>
  )
}
