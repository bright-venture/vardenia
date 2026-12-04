'use client'

import { useState } from 'react'
import { useDocumentInfo, useFormModified } from '@payloadcms/ui'
import { refusalWords } from '../../lib/payment-panel'

/**
 * "Photos missing" on a submission sent with "I'll add photos later"
 * (4 December 2026, lib/place-photo-later): what the team does next, and the
 * Resend photo link button (POST /api/resend-photo-link), which emails the
 * owner a new link for 14 days and ends the old one.
 *
 * Shown by SubmissionReview only while the form is sent and still open and a
 * photo is missing. The other way, after a call, needs no button: staff put
 * the photos the owner sent in the Logo and Main photo fields and save.
 */
export function PhotoFollowUp({ missing }: { missing: string[] }) {
  const { id } = useDocumentInfo()
  const modified = useFormModified()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sentUntil, setSentUntil] = useState<string | null>(null)

  async function resend() {
    setBusy(true)
    setError(null)
    try {
      const response = await fetch('/api/resend-photo-link', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ businessId: id }),
      })
      const body = (await response.json().catch(() => null)) as { expiresAt?: unknown } | null
      if (response.ok) {
        const until = typeof body?.expiresAt === 'string' ? new Date(body.expiresAt) : null
        setSentUntil(
          until && !Number.isNaN(until.getTime())
            ? until.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
            : 'in 14 days',
        )
      } else {
        setError(refusalWords(body, response.status))
      }
    } catch {
      setError('It did not go through. Check the connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={styles.box} role="group" aria-label="Photos missing">
      <p style={styles.title}>
        <span style={styles.tag}>Photos missing</span> {missing.join(' and ')}
      </p>
      <p style={styles.hint}>
        The owner chose to add the photos later. The link we emailed works for 14 days. After that,
        send a new link, or call the owner: upload the photos they send you in the Logo and Main
        photo fields, check them with the owner, then save. The listing cannot be published until
        both photos are in.
      </p>
      {error ? (
        <p role="alert" style={styles.error}>
          {error}
        </p>
      ) : null}
      {sentUntil ? (
        <p role="status" style={styles.done}>
          Sent. The new link works until {sentUntil}; the old one no longer works.
        </p>
      ) : (
        <p style={styles.buttons}>
          <button type="button" onClick={() => void resend()} disabled={busy || modified}>
            {busy ? 'Sending...' : 'Resend photo link'}
          </button>
          {modified ? <span style={styles.hint}> Save your changes first.</span> : null}
        </p>
      )}
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  box: {
    marginTop: 'var(--base)',
    padding: 'calc(var(--base) * 0.75)',
    border: '1px solid var(--theme-warning-500)',
    borderRadius: '6px',
    background: 'var(--theme-warning-50)',
  },
  title: { margin: 0, fontWeight: 600 },
  tag: {
    display: 'inline-block',
    padding: '0.1rem 0.5rem',
    borderRadius: '999px',
    background: 'var(--theme-warning-500)',
    color: 'var(--theme-elevation-0)',
    fontSize: '0.8rem',
  },
  hint: { margin: '0.5rem 0 0', fontSize: '0.85rem', color: 'var(--theme-elevation-800)' },
  error: { margin: '0.5rem 0 0', color: 'var(--theme-error-500)' },
  done: { margin: '0.5rem 0 0', color: 'var(--theme-success-500)' },
  buttons: { margin: '0.75rem 0 0' },
}
