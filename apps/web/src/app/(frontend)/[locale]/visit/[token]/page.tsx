import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { isLocale } from '@vardenia/i18n'
import config from '../../../../../payload.config'
import { Link } from '../../../../../i18n/routing'
import { bookingIdFromToken, visitSummary } from '../../../../../lib/attendance'
import { formatWhen } from '../../../../../lib/booking-email'
import { ReceiptPicker } from '../../../../../components/ReceiptPicker'

/**
 * "Did you go?" - opened from the email a guest gets after a visit.
 *
 * The email's buttons open this page rather than answering, because mail
 * scanners open every link in a message and would otherwise answer for the
 * guest. Here the guest presses once more, and the form posts to
 * /booking/attendance/answer, which comes back with `?done=`.
 *
 * No sign-in: the token in the address is signed for this one booking
 * (lib/attendance) and is the only permission needed.
 *
 * Once the guest has said they went, the page also takes their receipt
 * (lib/receipts). The account page and the passport link here for that, so
 * there is one receipt form however the guest arrives.
 */

/** What `?receipt=` from /booking/receipt says, as a message key. */
const RECEIPT_MESSAGE: Record<string, string> = {
  saved: 'receiptDone',
  'too-big': 'receiptTooBig',
  'bad-file': 'receiptBadType',
  'no-file': 'receiptNoFile',
  'no-amount': 'receiptNoAmount',
  already: 'receiptAlready',
  // The same receipt number at the same place was sent before (lib/receipts).
  duplicate: 'receiptDuplicate',
  closed: 'receiptClosed',
  'not-found': 'receiptError',
  error: 'receiptError',
}

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Did you go?',
  robots: { index: false, follow: false },
}

const PRIMARY =
  'rounded-md bg-cedar-900 text-surface-base hover:bg-cedar-700 px-5 py-3 text-sm font-semibold transition-colors'
const SECONDARY =
  'border-ink-100 text-ink-900 hover:border-ink-300 border rounded-md px-5 py-3 text-sm font-semibold transition-colors'

export default async function VisitPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; token: string }>
  searchParams: Promise<{ answer?: string; done?: string; receipt?: string }>
}) {
  const { locale, token } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const { answer, done, receipt } = await searchParams
  const t = await getTranslations('visit')
  const common = await getTranslations('common')

  const bookingId = bookingIdFromToken(token)
  const payload = await getPayload({ config })
  const visit = bookingId === null ? null : await visitSummary(payload, bookingId, locale)

  const shell = (children: React.ReactNode) => (
    <main
      data-task="visit"
      className="vd-task-page mx-auto flex min-h-[70vh] max-w-xl flex-col justify-center px-6 py-24"
    >
      <p className="text-gold-700 text-xs uppercase tracking-[0.2em]">{common('brand')}</p>
      {children}
      <div className="mt-10">
        <Link href="/directory" className={SECONDARY}>
          {t('browse')}
        </Link>
      </div>
    </main>
  )

  if (!visit) {
    return shell(
      <h1 className="font-display text-ink-900 mt-4 text-3xl leading-tight">{t('notFound')}</h1>,
    )
  }

  const when = formatWhen(visit.start, locale)

  const receiptMessage = receipt ? RECEIPT_MESSAGE[receipt] : undefined
  const receiptSection = (
    <section className="border-ink-100 mt-10 border-t pt-8">
      <h2 className="text-ink-900 text-lg font-semibold">{t('receiptTitle')}</h2>
      {receiptMessage ? (
        <p
          role={receipt === 'saved' ? 'status' : 'alert'}
          className={`mt-3 text-sm ${receipt === 'saved' ? 'text-ink-700' : 'text-state-danger'}`}
        >
          {t(receiptMessage)}
        </p>
      ) : null}
      {visit.receipt ? (
        <p className="text-ink-700 mt-3 text-sm">
          {visit.receipt.amount !== null
            ? t('receiptHave', {
                amount: new Intl.NumberFormat(locale, {
                  style: 'currency',
                  currency: visit.receipt.currency,
                  maximumFractionDigits: visit.receipt.currency === 'LBP' ? 0 : 2,
                }).format(visit.receipt.amount),
              })
            : t('receiptSent')}
        </p>
      ) : visit.receiptOpen ? (
        <form
          method="post"
          action="/booking/receipt"
          encType="multipart/form-data"
          className="mt-4 flex flex-col gap-4"
        >
          <p className="text-ink-500 text-sm">{t('receiptHint')}</p>
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="locale" value={locale} />
          <ReceiptPicker id="receipt-file" label={t('receiptFile')} />
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="receipt-amount" className="text-ink-700 block text-sm">
                {t('receiptAmount')}
              </label>
              <input
                id="receipt-amount"
                name="amount"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                required
                className="border-ink-100 focus:border-gold-500 text-ink-900 mt-2 w-40 rounded-md border bg-transparent px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label htmlFor="receipt-currency" className="text-ink-700 block text-sm">
                {t('receiptCurrency')}
              </label>
              <select
                id="receipt-currency"
                name="currency"
                defaultValue="USD"
                className="border-ink-100 text-ink-900 mt-2 rounded-md border bg-transparent px-3 py-2 text-sm"
              >
                <option value="USD">USD</option>
                <option value="LBP">LBP</option>
              </select>
            </div>
          </div>
          <div>
            <button type="submit" className={PRIMARY}>
              {t('receiptSend')}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  )

  // Just answered, or answered before: say what is recorded.
  if (done === 'recorded' || visit.answer) {
    const said = visit.answer ?? (done === 'recorded' ? answer : null)
    return shell(
      <>
        <h1 className="font-display text-ink-900 mt-4 text-3xl leading-tight md:text-4xl">
          {said === 'came' ? t('thanksCame') : t('thanksNot')}
        </h1>
        <p className="text-ink-500 mt-5">
          {visit.place} · {when}
        </p>
        {done !== 'recorded' && !receipt ? (
          <p className="text-ink-500 mt-4 text-sm">{t('already')}</p>
        ) : null}
        {said === 'came' && (visit.receipt || visit.receiptOpen || receiptMessage)
          ? receiptSection
          : null}
      </>,
    )
  }

  if (!visit.open || done === 'closed') {
    return shell(
      <>
        <h1 className="font-display text-ink-900 mt-4 text-3xl leading-tight">{t('closed')}</h1>
        <p className="text-ink-500 mt-5">
          {visit.place} · {when}
        </p>
      </>,
    )
  }

  const preferred = answer === 'did-not-come' ? 'did-not-come' : answer === 'came' ? 'came' : null

  return shell(
    <>
      <h1 className="font-display text-ink-900 mt-4 text-3xl leading-tight md:text-4xl">
        {t('question', { place: visit.place })}
      </h1>
      <p className="text-ink-500 mt-5">{t('when', { when })}</p>
      {done === 'error' ? <p className="text-ink-700 mt-4 text-sm">{t('error')}</p> : null}

      <form method="post" action="/booking/attendance/answer" className="mt-8">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="locale" value={locale} />
        {/* Optional, and read only with "Yes": what the venue is billed on is
            checked against it (core/attendance). A guest who leaves it empty
            has answered all the same. */}
        <label htmlFor="spent" className="text-ink-700 block text-sm">
          {t('spentLabel')}
        </label>
        <div className="border-ink-100 focus-within:border-gold-500 mt-2 flex max-w-[12rem] items-center overflow-hidden rounded-md border transition-colors">
          <span className="text-ink-500 ps-3 text-sm" aria-hidden>
            $
          </span>
          <input
            id="spent"
            name="spent"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            className="text-ink-900 w-full bg-transparent px-2 py-2 text-sm outline-none"
          />
        </div>
        <p className="text-ink-500 mt-1 text-xs">{t('spentHint')}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="submit"
            name="answer"
            value="came"
            className={preferred === 'did-not-come' ? SECONDARY : PRIMARY}
          >
            {t('yes')}
          </button>
          <button
            type="submit"
            name="answer"
            value="did-not-come"
            className={preferred === 'did-not-come' ? PRIMARY : SECONDARY}
          >
            {t('no')}
          </button>
        </div>
      </form>
      <p className="text-ink-500 mt-6 text-sm">{t('why')}</p>
    </>,
  )
}
