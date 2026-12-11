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
  /** Where staff open the file (Payload serves it to staff only). */
  url?: string | null
}

/**
 * The receipts of one business, newest first; empty while loading or on a
 * failure. Read again whenever `version` changes: a payment recorded with its
 * receipt from the panel's own buttons (11 December 2026), which reload the
 * listing but not the page.
 */
export function useReceipts(
  businessId: number | string | undefined | null,
  version: string | number = 0,
): StoredReceipt[] {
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
  }, [businessId, version])
  return receipts
}

/** Stores a receipt for a payment already recorded. Null on success, else the words to show. */
async function addReceipt(
  businessId: number | string,
  entryId: string,
  file: File,
): Promise<string | null> {
  try {
    const form = new FormData()
    form.set('businessId', String(businessId))
    form.set('entryId', entryId)
    form.set('file', file)
    const response = await fetch('/api/add-payment-receipt', {
      method: 'POST',
      credentials: 'same-origin',
      body: form,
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

/**
 * The Receipt cell of one money line: its state, and add (or replace). A receipt
 * added here is only saved; it goes to the owner attached to that step's email
 * the next time staff use "Resend email".
 */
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
  // The file box shows only when staff choose to add or replace a receipt.
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const mine = receipts.filter((r) => r.entryId === entryId)
  const live = mine.find((r) => r.voided !== true)

  if (entryVoided || (mine.length > 0 && !live)) {
    return <span>{mine.length > 0 ? 'Receipt voided' : ''}</span>
  }

  const save = async () => {
    if (!file) return
    setBusy(true)
    setError(null)
    const refused = await addReceipt(businessId, entryId, file)
    if (refused === null) {
      window.location.reload()
      return
    }
    setError(refused)
    setBusy(false)
  }

  return (
    <div data-receipt-cell>
      {live ? (
        <div>
          {live.sentAt
            ? `Sent to the owner with the email on ${when(live.sentAt)}`
            : 'Saved, not sent yet: use "Resend email" to send it'}
          {live.url ? (
            <>
              {' · '}
              <a href={live.url} target="_blank" rel="noopener noreferrer">
                Open receipt
              </a>
            </>
          ) : null}
        </div>
      ) : (
        <div>No receipt</div>
      )}
      {adding ? (
        <div>
          <input
            type="file"
            accept={ACCEPT}
            aria-label={live ? 'New receipt' : 'Receipt'}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            disabled={busy}
          />
          {file ? (
            <button type="button" onClick={() => void save()} disabled={busy}>
              {busy ? 'Saving...' : live ? 'Save new receipt' : 'Save receipt'}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setAdding(false)
              setFile(null)
            }}
            disabled={busy}
          >
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)}>
          {live ? 'Replace receipt' : 'Add receipt'}
        </button>
      )}
      {error ? <p role="alert">{error}</p> : null}
    </div>
  )
}
