'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { availableActions, type BookingStatus } from '@vardenia/core/booking'
import { useRouter } from '../i18n/routing'
import { readSpent } from '../lib/spent'
import { NOTICE_ERROR, SECONDARY_BUTTON, PRIMARY_BUTTON } from './formStyles'

/**
 * Accept, decline, or close out a booking.
 *
 * The buttons come from `availableActions('owner', status)` rather than from a
 * list written here, so what an owner is offered and what the server will accept
 * are the same rule read twice. A button that produces a 403 is worse than no
 * button.
 *
 * Posts to Payload's own `/api/bookings/:id`. No custom endpoint, because there
 * is nothing for one to add: the Bookings collection already filters updates to
 * the businesses this owner manages, and `guardBookingWrite` already refuses an
 * illegal or unauthorised transition. A route in front of that would be a second
 * place for the rules to live and drift.
 */

const LABEL_KEY: Partial<Record<BookingStatus, string>> = {
  confirmed: 'accept',
  cancelled: 'decline',
  completed: 'markCompleted',
  'no-show': 'markNoShow',
}

/**
 * Turning a request down and calling off a booking you accepted are not the same
 * act, and until now both buttons said "Decline".
 *
 * The customer already hears the difference - `outcomeFor` sends "we could not
 * take your booking" for one and "your booking has been cancelled" for the
 * other. The venue was pressing a button that described neither. Worse, on a
 * table it had already confirmed, "Decline" reads like refusing a request that
 * is no longer outstanding, which is the sort of wording that makes somebody
 * hesitate over the right button.
 */
const labelFor = (from: BookingStatus, to: BookingStatus): string => {
  if (to === 'cancelled') return from === 'pending' ? 'decline' : 'cancelBooking'
  return LABEL_KEY[to] ?? 'accept'
}

export function BookingActions({
  id,
  status,
  /**
   * Whether the booking's end time has passed. Computed on the server and
   * handed down, rather than read from the clock here: this is a client
   * component, and a render that reads `Date.now()` is both impure and a
   * hydration mismatch waiting to happen.
   */
  ended,
  /**
   * What the guest spent, as this venue entered it, or null. The commission is
   * taken of it (core/booking-fees), so "Mark as done" asks for it, and a visit
   * closed without one - by the team, after the seven days - offers to add it.
   */
  amount = null,
  restaurant = false,
}: {
  id: number | string
  status: BookingStatus
  ended: boolean
  amount?: number | null
  /**
   * A restaurant's decline also asks what it can offer today (Task 5). Any
   * other listing keeps the single reason field. Decided on the server
   * (isRestaurantListing) and handed down.
   */
  restaurant?: boolean
}) {
  const t = useTranslations('partner')
  const common = useTranslations('common')
  const locale = useLocale()
  const router = useRouter()

  /** Asking what the guest spent: to mark the visit done, or for one already done. */
  const [askingSpent, setAskingSpent] = useState<'complete' | 'add' | null>(null)
  const [spent, setSpent] = useState('')

  const [busy, setBusy] = useState<BookingStatus | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  /**
   * Which action is waiting on a reason, if any.
   *
   * Turning somebody away is the one action here that sends a message written in
   * the venue's name, so it gets a step rather than firing on the first click.
   * That is the same instinct the button weights already encode: accepting is
   * the primary, everything else is deliberately quieter, and declining
   * somebody's evening should take a moment's thought.
   */
  const [asking, setAsking] = useState<BookingStatus | null>(null)
  const [reason, setReason] = useState('')
  const [availability, setAvailability] = useState('')
  /**
   * "Did not arrive" is final and follows the guest: the count shows on their
   * next request to this venue. It was one click, next to "Completed", on the
   * row a venue is marking up at the end of a busy night. Now it asks once.
   */
  const [confirmingNoShow, setConfirmingNoShow] = useState(false)

  const actions = availableActions('owner', status, ended)
  const missingAmount = status === 'completed' && (amount === null || amount === undefined)
  const dollars = (value: number) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(value)

  if (status === 'completed' && !missingAmount && askingSpent === null) {
    return (
      <p className="text-ink-500 mt-3 text-xs">
        {t('spentShown', { amount: dollars(amount as number) })}
      </p>
    )
  }
  if (actions.length === 0 && !missingAmount) return null

  /**
   * The button that looks like the answer. Accept, usually; but a request whose
   * date has passed unanswered is almost always closed by declining it, and the
   * row's note says so, so the dark button follows the note.
   */
  const primary: BookingStatus = status === 'pending' && ended ? 'cancelled' : 'confirmed'

  async function change(
    to: BookingStatus,
    withReason = '',
    spentAmount: number | null = null,
    withAvailability = '',
  ) {
    setProblem(null)
    setBusy(to)

    try {
      const response = await fetch(`/api/bookings/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        /**
         * The reason rides along with the status in one PATCH rather than a
         * second request. `notifyBookingStatus` writes to the customer from
         * `afterChange` on the same write, so a reason arriving a moment later
         * would land after the email had already gone.
         */
        body: JSON.stringify({
          ...(to === status ? {} : { status: to }),
          ...(withReason ? { declineReason: withReason } : {}),
          ...(withAvailability ? { availabilityToday: withAvailability } : {}),
          ...(spentAmount !== null ? { amount: spentAmount } : {}),
        }),
      })

      if (response.ok) {
        setAsking(null)
        setReason('')
        setAvailability('')
        setAskingSpent(null)
        setSpent('')
        // The list is server-rendered, so the new status only appears once the
        // server component runs again.
        router.refresh()
        return
      }

      const body = (await response.json().catch(() => null)) as {
        errors?: { message?: string }[]
      } | null
      setProblem(body?.errors?.[0]?.message ?? common('error'))
    } catch {
      setProblem(common('error'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mt-3">
      {problem ? (
        <p className={`${NOTICE_ERROR} mb-3`} role="alert">
          {problem}
        </p>
      ) : null}

      {askingSpent ? (
        /*
          The amount rides in the same PATCH as "completed", so the server's
          rule that a venue marking a visit done says what was spent
          (guardBookingWrite) is met in one save. Once given it is final for
          the venue, and the hint says so.
        */
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const value = readSpent(spent)
            if (value === null) {
              setProblem(t('spentRequired'))
              return
            }
            void change(askingSpent === 'complete' ? 'completed' : status, '', value)
          }}
          className="border-ink-100 mt-1 border-s-2 ps-3"
        >
          <label className="text-ink-700 block text-xs" htmlFor={`spent-${id}`}>
            {t('spentLabel')}
          </label>
          <p className="text-ink-500 mt-0.5 text-[11px]">{t('spentHint')}</p>
          <div className="border-ink-100 focus-within:border-gold-500 mt-2 flex max-w-[12rem] items-center overflow-hidden rounded-md border transition-colors">
            <span className="text-ink-500 ps-3 text-sm" aria-hidden>
              $
            </span>
            <input
              id={`spent-${id}`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={spent}
              onChange={(event) => setSpent(event.target.value)}
              autoFocus
              className="text-ink-900 w-full bg-transparent px-2 py-2 text-sm outline-none"
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={busy !== null}
              className={`${PRIMARY_BUTTON} px-4 py-2 text-xs`}
            >
              {busy !== null
                ? t('working')
                : askingSpent === 'complete'
                  ? t('markCompleted')
                  : t('spentSave')}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => {
                setAskingSpent(null)
                setSpent('')
                setProblem(null)
              }}
              className={`${SECONDARY_BUTTON} px-4 py-2 text-xs`}
            >
              {common('close')}
            </button>
          </div>
        </form>
      ) : missingAmount ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-ink-700 text-xs">{t('spentMissing')}</p>
          <button
            type="button"
            onClick={() => setAskingSpent('add')}
            className={`${SECONDARY_BUTTON} px-4 py-2 text-xs`}
          >
            {t('addSpent')}
          </button>
        </div>
      ) : confirmingNoShow ? (
        <div className="border-state-danger mt-1 border-s-2 ps-3" role="group">
          <p className="text-ink-700 text-sm">{t('noShowConfirm')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void change('no-show').then(() => setConfirmingNoShow(false))}
              className={`${SECONDARY_BUTTON} px-4 py-2 text-xs`}
            >
              {busy === 'no-show' ? t('working') : t('noShowConfirmAction')}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => setConfirmingNoShow(false)}
              className={`${SECONDARY_BUTTON} px-4 py-2 text-xs`}
            >
              {common('close')}
            </button>
          </div>
        </div>
      ) : asking ? (
        /*
          A form, so Enter sends it and Escape is the browser's own affair. The
          field is optional and says so: a venue that just wants the request gone
          presses the button and types nothing, which is the same single decision
          it always was, one click deeper.
        */
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void change(asking, reason.trim(), null, restaurant ? availability.trim() : '')
          }}
          className="border-ink-100 mt-1 border-s-2 ps-3"
        >
          <label className="text-ink-700 block text-xs" htmlFor={`reason-${id}`}>
            {t('declineReasonLabel')}
          </label>
          <p className="text-ink-500 mt-0.5 text-[11px]">{t('declineReasonHint')}</p>

          <input
            id={`reason-${id}`}
            type="text"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            // Matches the field on the Bookings collection, so the limit is felt
            // where it is typed rather than reported as an error afterwards.
            maxLength={500}
            autoFocus
            placeholder={t('declineReasonPlaceholder')}
            className="border-ink-100 focus-within:border-gold-500 text-ink-900 placeholder:text-ink-500 mt-2 w-full rounded-md border bg-transparent px-3 py-2 text-sm outline-none transition-colors"
          />

          {restaurant ? (
            <>
              <label className="text-ink-700 mt-3 block text-xs" htmlFor={`availability-${id}`}>
                {t('declineAvailabilityLabel')}
              </label>
              <p className="text-ink-500 mt-0.5 text-[11px]">{t('declineAvailabilityHint')}</p>
              <textarea
                id={`availability-${id}`}
                value={availability}
                onChange={(event) => setAvailability(event.target.value)}
                maxLength={300}
                rows={2}
                placeholder={t('declineAvailabilityPlaceholder')}
                className="border-ink-100 focus-within:border-gold-500 text-ink-900 placeholder:text-ink-500 mt-2 w-full rounded-md border bg-transparent px-3 py-2 text-sm outline-none transition-colors"
              />
            </>
          ) : null}

          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={busy !== null}
              className={`${SECONDARY_BUTTON} px-4 py-2 text-xs`}
            >
              {busy === asking ? t('working') : t(labelFor(status, asking))}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => {
                setAsking(null)
                setReason('')
                setAvailability('')
              }}
              className={`${SECONDARY_BUTTON} px-4 py-2 text-xs`}
            >
              {common('close')}
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {actions.map((to) => (
            <button
              key={to}
              type="button"
              disabled={busy !== null}
              // Cancelling is the only action that writes to the guest in the
              // venue's name, so it asks first. Everything else fires.
              onClick={() =>
                to === 'cancelled'
                  ? setAsking(to)
                  : to === 'no-show'
                    ? setConfirmingNoShow(true)
                    : to === 'completed'
                      ? setAskingSpent('complete')
                      : change(to)
              }
              // Accepting is the common action on a pending booking, so it gets
              // the weight. Everything else is deliberately quieter - declining
              // somebody's evening should take a moment's thought.
              className={`${to === primary ? PRIMARY_BUTTON : SECONDARY_BUTTON} px-4 py-2 text-xs`}
            >
              {busy === to ? t('working') : t(labelFor(status, to))}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
