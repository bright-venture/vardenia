'use client'

import { useId, useState } from 'react'
import { useTranslations } from 'next-intl'
import { HINT, INPUT, LABEL } from './formStyles'

/**
 * "What is the problem?" for a guest reporting a visit (18 December 2026): a
 * dropdown with two reasons, and, for "the amount differs", the amount they
 * paid. Used on the report page (a plain form post) and on the scan screen
 * (JSON), so the fields carry names for the first and report their value for
 * the second.
 *
 * `fixedBill`: the bill is the price agreed when the booking was made (a
 * nightlife package), so there is no amount to dispute and only "did not come"
 * is offered. A package bill the venue changed can be disputed like any other.
 */
export interface ProblemChoice {
  reason: '' | 'did-not-come' | 'amount-differs'
  amount: string
}

export function ProblemReasonFields({
  fixedBill = false,
  onChange,
}: {
  fixedBill?: boolean
  onChange?: (choice: ProblemChoice) => void
}) {
  const t = useTranslations('problemReason')
  const id = useId()
  const [choice, setChoice] = useState<ProblemChoice>({ reason: '', amount: '' })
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
          <option value="">{t('choose')}</option>
          <option value="did-not-come">{t('didNotCome')}</option>
          {fixedBill ? null : <option value="amount-differs">{t('amountDiffers')}</option>}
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
