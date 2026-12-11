'use client'

import { useEffect, useState } from 'react'
import { refusalWords } from '../../lib/payment-panel'

/**
 * The receipt of a payment, on the "Payment and review" panel: staff upload one
 * for the downpayment or the rest, and it is emailed to the owner (the only use
 * of it; lib/place-payment-receipt). Optional. It can be added after the
 * payment was recorded, and sent again.
 */

export interface StoredReceipt {
  id: number | string
  entryId: string
  sentAt?: string | null
  voided?: boolean | null
}

/** The receipts of one business, newest first; empty while loading or on a failure. */
export function useReceipts(businessId: number | string | undefined | null): StoredReceipt[] {
  const [receipts, setReceipts] = useState<StoredReceipt[]>([])
  useEffect(() => {
    if (businessId === undefined || businessId === null) return
    let cancelled = false
    fetch(
      `/api/place-payment-receipts?where[business][equals]=${encodeURIComponent(String(businessId))}&depth=0&limit=100&sort=-createdAt`,
      { credentials: 'same-origin' },
    )
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((body: { docs?: StoredReceipt[] }) => {
        if (!cancelled) setReceipts(body.docs ?? [])
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [businessId])
  return receipts
}

/**
 * Sends the receipt: with a file it uploads and emails it, without one it sends
 * the stored receipt again. Resolves to null on success, else the words to show.
 */
export async function sendReceipt(
  businessId: number | string,
  entryId: string,
  file?: File | null,
): Promise<string | null> {
  try {
    const response = file
      ? await (() => {
          const form = new FormData()
          form.set('businessId', String(businessId))
          form.set('entryId', entryId)
          form.set('file', file)
          return fetch('/api/send-payment-receipt', {
            method: 'POST',
            credentials: 'same-origin',
            body: form,
          })
        })()
      : await fetch('/api/send-payment-receipt', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ businessId: String(businessId), entryId }),
        })
    if (response.ok) return null
    return refusalWords(await response.json().catch(() => null), response.status)
  } catch {
    return 'It did not go through. Check the connection and try again.'
  }
}

const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp'

const when = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : ''

/** The Receipt cell of one money line: its state, add, and send again. */
export function ReceiptCell({
  businessId,
  entryId,
  entryVoided,
  receipts,
}: {
  businessId: number | string
  entryId: string
  entryVoided: boolean
  receipts: StoredReceipt[]
}) {
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mine = receipts.filter((r) => r.entryId === entryId)
  const live = mine.find((r) => r.voided !== true)

  if (entryVoided || (mine.length > 0 && !live)) {
    return <span>{mine.length > 0 ? 'Receipt voided' : ''}</span>
  }

  const run = async (chosen: File | null) => {
    setBusy(true)
    setError(null)
    const refused = await sendReceipt(businessId, entryId, chosen)
    if (refused === null) {
      window.location.reload()
      return
    }
    setError(refused)
    setBusy(false)
  }

  return (
    <div>
      {live ? (
        <div>
          {live.sentAt ? `Receipt sent ${when(live.sentAt)}` : 'Receipt saved, not sent'}{' '}
          <button type="button" onClick={() => void run(null)} disabled={busy}>
            {busy && !file ? 'Sending...' : 'Send receipt again'}
          </button>
        </div>
      ) : null}
      <div>
        <input
          type="file"
          accept={ACCEPT}
          aria-label={live ? 'New receipt' : 'Receipt'}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          disabled={busy}
        />
        {file ? (
          <button type="button" onClick={() => void run(file)} disabled={busy}>
            {busy ? 'Sending...' : live ? 'Replace and email' : 'Email receipt'}
          </button>
        ) : null}
      </div>
      {error ? <p role="alert">{error}</p> : null}
    </div>
  )
}
