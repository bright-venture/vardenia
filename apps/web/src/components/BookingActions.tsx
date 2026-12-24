'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { availableActions, type BookingStatus } from '@vardenia/core/booking'
import {
  BILL_CHANGE_REASONS,
  STAY_BILL_CHANGE_REASONS,
  MAX_BILL_CHANGE_NOTE,
  type BillChange,
  type BillChangeReason,
} from '@vardenia/core/nightlife'
import { CONFIRM_WITHIN_HOURS, type VisitStage } from '@vardenia/core/visit-confirmation'
import type { Locale } from '@vardenia/i18n'
import { formatBeirut } from '../lib/beirut'
import { useRouter } from '../i18n/routing'
import { readSpent } from '../lib/spent'
import { BillChangeLine } from './BillChangeLine'
import { INPUT, NOTICE_ERROR, SECONDARY_BUTTON, PRIMARY_BUTTON } from './formStyles'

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
  started = ended,
  billing = true,
  /**
   * What the guest spent, as this venue entered it, or null. The commission is
   * taken of it (core/booking-fees).
   */
  amount = null,
  restaurant = false,
  /**
   * The booking's own rule for cancelling and "Did not arrive" (core
   * ownerVisitMoves), worked out on the server. Null: the general rule.
   */
  ownerMoves = null,
  /**
   * Where the visit stands (core `visitStage`, worked out on the server so the
   * card and the rules read the same function). Absent means `closed`: nothing
   * to do with a bill.
   */
  stage,
  /**
   * The QR code as an image data URL, built on the server from the signed token
   * so the token is never assembled in the browser. Only sent when awaiting a scan.
   */
  qr = null,
  /** ISO instant the amount was entered; the 24 h auto-complete counts from it. */
  amountEnteredAt = null,
  /** The booked price of a stay or a nightlife package: the bill, unless the venue says why not. */
  fixedBill = null,
  /** That price is a stay's, which has its own words and reasons. */
  stay = false,
  billChange = null,
  /** ISO instant the visit was confirmed, and how. Null on older completed bookings. */
  visitConfirmedAt = null,
  visitConfirmedBy = null,
}: {
  id: number | string
  status: BookingStatus
  ended: boolean
  /** Whether the booking has started: the bill can be entered from then. */
  started?: boolean
  /** False hides the whole after-visit bill flow (lib/feature-flags). */
  billing?: boolean
  amount?: number | null
  stage: VisitStage
  qr?: string | null
  amountEnteredAt?: string | null
  fixedBill?: number | null
  stay?: boolean
  /** The entered bill is not the booked price, and why (core billChangeOf). */
  billChange?: BillChange | null
  visitConfirmedAt?: string | null
  visitConfirmedBy?: 'scan' | 'auto' | null
  /**
   * A restaurant's decline also asks what it can offer today (Task 5). Any
   * other listing keeps the single reason field. Decided on the server
   * (isRestaurantListing) and handed down.
   */
  restaurant?: boolean
  ownerMoves?: { mayCancel: boolean; mayMarkNoShow: boolean } | null
}) {
  const t = useTranslations('partner')
  const c = useTranslations('billChange')
  const common = useTranslations('common')
  const locale = useLocale()
  const router = useRouter()

  /** Entering (or changing) the bill. */
  const [askingBill, setAskingBill] = useState(false)
  const [bill, setBill] = useState('')
  /** The bill is not the booked price: another figure, and why. */
  const [different, setDifferent] = useState(false)
  const [changeReason, setChangeReason] = useState<BillChangeReason | ''>('')
  const [changeNote, setChangeNote] = useState('')
  const asBooked = fixedBill !== null && !different

  /** Opens on what is saved: the booked price, or the changed bill with its reason. */
  const openBill = () => {
    setProblem(null)
    setDifferent(billChange !== null)
    setBill(billChange !== null && amount != null ? String(amount) : '')
    setChangeReason(billChange?.reason ?? '')
    setChangeNote(billChange?.note ?? '')
    setAskingBill(true)
  }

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

  // The owner never completes a booking any more: the guest's scan (or the 24 h
  // rule) does. `completed` is filtered out as well as absent from the core rule,
  // so a button for it cannot come back by accident.
  const actions = availableActions('owner', status, ended, { ownerMoves }).filter(
    (to) =>
      to !== 'completed' &&
      // A bill means the guest came: no "Did not arrive" once one is entered
      // (guardBookingWrite refuses it too, or the commission could be dodged).
      !(to === 'no-show' && stage === 'awaiting-scan') &&
      // Nor "Cancel": the guest is being asked to scan, and the guard refuses it.
      !(to === 'cancelled' && stage === 'awaiting-scan'),
  )
  const dollars = (value: number) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' }).format(value)
  const clock = (iso: string | null | undefined) =>
    iso ? formatBeirut(new Date(iso), locale as Locale) : null

  /*
    A completed booking is read-only for the venue. The old "add the amount to a
    completed booking that has none" path is gone on purpose: the server now
    refuses an owner's amount once a booking is completed (guardBookingWrite), so
    offering it would be a button that produces a 403. Staff fix a missing amount
    in the admin.
  */
  if (status === 'completed') {
    if (!billing) return null
    if (amount === null || amount === undefined) return null
    if (!visitConfirmedBy) {
      // Completed before visit confirmation existed: the amount only, as before.
      return (
        <p className="text-ink-500 mt-3 text-xs">{t('spentShown', { amount: dollars(amount) })}</p>
      )
    }
    const when = clock(visitConfirmedAt)
    return (
      <div className="mt-3 text-xs">
        <p className="text-ink-900 font-medium">
          {visitConfirmedBy === 'scan' ? t('billConfirmedByScan') : t('billCompletedWithoutScan')}
        </p>
        <p className="text-ink-500 mt-0.5">
          {dollars(amount)}
          {when ? ` · ${when}` : ''}
        </p>
        <BillChangeLine change={billChange} money={dollars} className="mt-0.5" />
      </div>
    )
  }
  const showBillEntry = billing && (askingBill || (stage === 'before-bill' && started))
  if (actions.length === 0 && stage !== 'awaiting-scan' && !showBillEntry) return null

  /**
   * The button that looks like the answer. Accept, usually; but a request whose
   * date has passed unanswered is almost always closed by declining it, and the
   * row's note says so, so the dark button follows the note.
   */
  const primary: BookingStatus = status === 'pending' && ended ? 'cancelled' : 'confirmed'

  async function change(
    to: BookingStatus,
    withReason = '',
    billAmount: number | null = null,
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
          ...(billAmount !== null ? { amount: billAmount } : {}),
          // The booked price needs no reason; the server drops an earlier one.
          ...(billAmount !== null && fixedBill !== null && billAmount !== fixedBill
            ? {
                billChangeReason: changeReason,
                billChangeNote: changeReason === 'other' ? changeNote.trim() : null,
              }
            : {}),
        }),
      })

      if (response.ok) {
        setAsking(null)
        setReason('')
        setAvailability('')
        setAskingBill(false)
        setBill('')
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

      {askingBill ? (
        /*
          Only the amount is sent, in its own PATCH: the guard accepts it on a
          confirmed booking whose end has passed and re-stamps `amountEnteredAt`,
          which is what retires an earlier QR. The status never changes here.
        */
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const value = asBooked ? fixedBill : readSpent(bill)
            if (value === null) {
              setProblem(t('billRequired'))
              return
            }
            if (fixedBill !== null && !asBooked && value !== fixedBill) {
              if (changeReason === '') {
                setProblem(c('reasonRequired'))
                return
              }
              if (changeReason === 'other' && !changeNote.trim()) {
                setProblem(c('noteRequired'))
                return
              }
            }
            void change(status, '', value)
          }}
          className="border-ink-100 mt-1 border-s-2 ps-3"
        >
          {fixedBill !== null ? (
            <fieldset>
              <legend className="text-ink-900 text-sm font-medium">{t('billAmountLabel')}</legend>
              <p className="text-ink-500 mt-0.5 text-xs">
                {t(stay ? 'billStayHint' : 'billFixedHint')}
              </p>
              {[false, true].map((option) => (
                <label
                  key={String(option)}
                  className="text-ink-900 flex min-h-[44px] items-center gap-2.5 text-sm"
                >
                  <input
                    type="radio"
                    name={`bill-kind-${id}`}
                    checked={different === option}
                    onChange={() => {
                      setDifferent(option)
                      setProblem(null)
                    }}
                    className="accent-gold-700 h-4 w-4 shrink-0"
                  />
                  {option ? c('different') : c('asBooked', { amount: dollars(fixedBill) })}
                </label>
              ))}
            </fieldset>
          ) : null}
          {asBooked ? null : (
            <>
              <label className="text-ink-900 block text-sm font-medium" htmlFor={`bill-${id}`}>
                {t('billAmountLabel')}
              </label>
              <p className="text-ink-500 mt-0.5 text-xs">{t('billHint')}</p>
              {/* One box with the currency as a fixed prefix. The focus ring is the
              box's: the site-wide outline sits 5px outside the input, and this
              box clipped it into a stray gold bar beside the "$" (9 December
              2026), so the input itself draws none. */}
              <div
                dir="ltr"
                className="vd-field-group border-ink-300 bg-surface-raised mt-2 flex h-11 w-full max-w-[14rem] items-stretch overflow-hidden rounded-md border transition-colors"
              >
                <span
                  className="text-ink-500 border-ink-100 bg-surface-sunken flex items-center border-e px-3 text-sm font-medium"
                  aria-hidden
                >
                  USD
                </span>
                <input
                  id={`bill-${id}`}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={bill}
                  onChange={(event) => setBill(event.target.value)}
                  autoFocus
                  placeholder="0.00"
                  className="text-ink-900 placeholder:text-ink-500 w-full min-w-0 bg-transparent px-3 text-base tabular-nums"
                />
              </div>
            </>
          )}
          {fixedBill !== null && !asBooked ? (
            <div className="mt-3 max-w-sm">
              <label
                className="text-ink-900 block text-sm font-medium"
                htmlFor={`bill-reason-${id}`}
              >
                {c('reasonLabel')}
              </label>
              <select
                id={`bill-reason-${id}`}
                value={changeReason}
                onChange={(event) => setChangeReason(event.target.value as BillChangeReason | '')}
                className={`${INPUT} mt-1.5`}
              >
                <option value="">{c('choose')}</option>
                {(stay ? STAY_BILL_CHANGE_REASONS : BILL_CHANGE_REASONS).map((value) => (
                  <option key={value} value={value}>
                    {c(`reason.${value}`)}
                  </option>
                ))}
              </select>
              {changeReason === 'other' ? (
                <>
                  <label
                    className="text-ink-900 mt-3 block text-sm font-medium"
                    htmlFor={`bill-note-${id}`}
                  >
                    {c('noteLabel')}
                  </label>
                  <input
                    id={`bill-note-${id}`}
                    type="text"
                    dir="auto"
                    maxLength={MAX_BILL_CHANGE_NOTE}
                    value={changeNote}
                    onChange={(event) => setChangeNote(event.target.value)}
                    className={`${INPUT} mt-1.5`}
                  />
                </>
              ) : null}
              <p className="text-ink-500 mt-1.5 text-xs">{c('guestSees')}</p>
            </div>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={busy !== null}
              className={`${PRIMARY_BUTTON} px-4 py-2 text-xs`}
            >
              {busy !== null ? t('working') : t('billSave')}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => {
                setAskingBill(false)
                setBill('')
                setProblem(null)
              }}
              className={`${SECONDARY_BUTTON} px-4 py-2 text-xs`}
            >
              {common('close')}
            </button>
          </div>
        </form>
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
            className="border-ink-100 text-ink-900 placeholder:text-ink-500 mt-2 w-full rounded-md border bg-transparent px-3 py-2 text-sm outline-none transition-colors"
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
                className="border-ink-100 text-ink-900 placeholder:text-ink-500 mt-2 w-full rounded-md border bg-transparent px-3 py-2 text-sm outline-none transition-colors"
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
          {billing && stage === 'awaiting-scan' && amount !== null ? (
            <div className="border-ink-100 w-full rounded-md border p-4">
              {/* The image is made on the server from the signed token. Large,
                  white and unstyled around the code: a phone has to read it. */}
              {qr ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qr}
                  alt={t('billQrAlt')}
                  width={256}
                  height={256}
                  className="mx-auto h-auto w-full max-w-[16rem] bg-white"
                />
              ) : null}
              <p className="text-ink-900 mt-3 text-center text-lg font-medium">{dollars(amount)}</p>
              <BillChangeLine change={billChange} money={dollars} className="text-center" />
              <p className="text-ink-700 mt-1 text-center text-xs">{t('billAwaitingScan')}</p>
              {amountEnteredAt ? (
                <p className="text-ink-500 mt-0.5 text-center text-xs">
                  {t('billCompletesAt', {
                    time: formatBeirut(
                      new Date(
                        new Date(amountEnteredAt).getTime() + CONFIRM_WITHIN_HOURS * 3_600_000,
                      ),
                      locale as Locale,
                    ),
                  })}
                </p>
              ) : null}
              <div className="mt-3 flex justify-center">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={openBill}
                  className={`${SECONDARY_BUTTON} px-4 py-2 text-xs`}
                >
                  {t('billChange')}
                </button>
              </div>
            </div>
          ) : null}
          {billing && stage === 'before-bill' && started ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={openBill}
              className={`${PRIMARY_BUTTON} px-4 py-2 text-xs`}
            >
              {t('enterBill')}
            </button>
          ) : null}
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
