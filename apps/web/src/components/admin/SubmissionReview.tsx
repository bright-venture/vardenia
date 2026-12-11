'use client'

import { useEffect, useState } from 'react'
import { useFormFields } from '@payloadcms/ui'
import { PHOTO_STEP_STATUSES } from '../../hooks/recordSubmissionHistory'
import { reviewRows, type ReviewValues } from '../../lib/submission-review'
import { PhotoFollowUp } from './PhotoFollowUp'
import { isFreeBranch } from '../../lib/branch-kind'

/**
 * Everything staff need to review a submitted business, in one place at the top
 * of the Submission tab: owner, reference, page number, layout, when it was
 * submitted, the terms and the price agreed, and the logo and main photo.
 *
 * Display only, read from the form's current values. Nothing is stored here and
 * no payment field is shown. The photos are fetched with the staff member's own
 * session, so the media access rules apply as they do in the media list.
 */

const mediaId = (value: unknown): number | string | null => {
  if (typeof value === 'number' || typeof value === 'string') return value
  const id = (value as { id?: unknown } | null)?.id
  return typeof id === 'number' || typeof id === 'string' ? id : null
}

interface Photo {
  url: string
  alt: string
}

function usePhoto(id: number | string | null): Photo | null {
  // Keyed by the id it was fetched for, so a changed id never shows the old photo.
  const [loaded, setLoaded] = useState<{ id: number | string; photo: Photo | null } | null>(null)
  useEffect(() => {
    if (id === null) return
    let cancelled = false
    fetch(`/api/media/${encodeURIComponent(String(id))}?depth=0`, { credentials: 'same-origin' })
      .then((response) => (response.ok ? response.json() : null))
      .then(
        (doc: { url?: string; alt?: string; sizes?: { thumbnail?: { url?: string } } } | null) => {
          if (cancelled) return
          const url = doc?.sizes?.thumbnail?.url ?? doc?.url
          setLoaded({ id, photo: url ? { url, alt: doc?.alt ?? '' } : null })
        },
      )
      .catch(() => {
        if (!cancelled) setLoaded({ id, photo: null })
      })
    return () => {
      cancelled = true
    }
  }, [id])
  return id !== null && loaded?.id === id ? loaded.photo : null
}

/** How many places the join holds in the form's state ({ docs: [...] }). */
const placesIn = (value: unknown): number => {
  const docs = (value as { docs?: unknown } | null | undefined)?.docs
  return Array.isArray(docs) ? docs.length : 0
}

/** The form a location was paid on (11 December 2026), as the review reads it. */
interface PaidForm {
  id: number
  name: string
  values: ReviewValues
}

interface FormDoc {
  name?: unknown
  submission?: {
    status?: unknown
    plan?: unknown
    ownerName?: unknown
    ownerEmail?: unknown
    ownerPhone?: unknown
    submittedAt?: unknown
    reference?: unknown
    payment?: { method?: unknown }
    terms?: {
      version?: unknown
      priceAtAcceptance?: unknown
      currency?: unknown
      termMonths?: unknown
      acceptedAt?: unknown
    }
  }
}

function usePaidForm(id: number | null): PaidForm | null {
  const [form, setForm] = useState<PaidForm | null>(null)
  useEffect(() => {
    if (id === null) return
    let cancelled = false
    fetch(`/api/businesses/${id}?depth=0&draft=true`, { credentials: 'same-origin' })
      .then((response) => (response.ok ? response.json() : null))
      .then((doc: FormDoc | null) => {
        if (cancelled || !doc) return
        const sub = doc.submission ?? {}
        setForm({
          id,
          name: typeof doc.name === 'string' ? doc.name : '',
          values: {
            status: sub.status,
            plan: sub.plan,
            ownerName: sub.ownerName,
            ownerEmail: sub.ownerEmail,
            ownerPhone: sub.ownerPhone,
            payMethod: sub.payment?.method,
            submittedAt: sub.submittedAt,
            reference: sub.reference,
            termsVersion: sub.terms?.version,
            priceAtAcceptance: sub.terms?.priceAtAcceptance,
            currency: sub.terms?.currency,
            termMonths: sub.terms?.termMonths,
            termsAcceptedAt: sub.terms?.acceptedAt,
          },
        })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [id])
  return id !== null && form?.id === id ? form : null
}

const idOf = (value: unknown): number | null => {
  const id = typeof value === 'object' && value !== null ? (value as { id?: unknown }).id : value
  return typeof id === 'number' && Number.isInteger(id) ? id : null
}

export function SubmissionReview() {
  const values = useFormFields(([fields]): ReviewValues & { hero: unknown; logo: unknown } => ({
    status: fields?.['submission.status']?.value,
    plan: fields?.['submission.plan']?.value,
    ownerName: fields?.['submission.ownerName']?.value,
    ownerEmail: fields?.['submission.ownerEmail']?.value,
    ownerPhone: fields?.['submission.ownerPhone']?.value,
    payMethod: fields?.['submission.payment.method']?.value,
    submittedAt: fields?.['submission.submittedAt']?.value,
    reference: fields?.['submission.reference']?.value,
    termsVersion: fields?.['submission.terms.version']?.value,
    priceAtAcceptance: fields?.['submission.terms.priceAtAcceptance']?.value,
    currency: fields?.['submission.terms.currency']?.value,
    termMonths: fields?.['submission.terms.termMonths']?.value,
    termsAcceptedAt: fields?.['submission.terms.acceptedAt']?.value,
    rejectionReason: fields?.['submission.rejectionReason']?.value,
    rejectedAt: fields?.['submission.rejectedAt']?.value,
    listingNumber: fields?.listingNumber?.value,
    placesCount: placesIn(fields?.magazinePlaces?.value),
    hero: fields?.heroImage?.value,
    logo: fields?.logo?.value,
  }))
  // A location a magazine form made: the owner, terms and price are that
  // form's, read from it (never copied); the places and photos are its own.
  const paidWithId = idOf(useFormFields(([fields]) => fields?.paidWith?.value))
  const paidForm = usePaidForm(values.reference ? null : paidWithId)
  const hero = usePhoto(mediaId(values.hero))
  const logo = usePhoto(mediaId(values.logo))
  const rows = reviewRows(
    paidForm ? { ...paidForm.values, placesCount: values.placesCount } : values,
  )
  // Sent with "I'll add photos later" and a photo still missing.
  const missing = [
    ...(mediaId(values.logo) === null ? ['Logo'] : []),
    ...(mediaId(values.hero) === null ? ['Main photo'] : []),
  ]
  const followUp =
    missing.length > 0 &&
    typeof values.status === 'string' &&
    PHOTO_STEP_STATUSES.has(values.status)
  const branchOf = useFormFields(([fields]) => fields?.branchOf?.value)
  const brand = useFormFields(([fields]) => fields?.brand?.value)
  const issue = useFormFields(([fields]) => fields?.issue?.value)
  // A free branch has its own review (BranchReview): no form, terms or payment.
  if (
    isFreeBranch({
      branchOf,
      brand,
      issue,
      submission: { plan: values.plan, submittedAt: values.submittedAt },
    })
  ) {
    return null
  }

  return (
    <section style={styles.wrap} aria-label="Submission review">
      {paidWithId !== null && !values.reference ? (
        <p style={{ margin: '0 0 1rem' }} data-paid-with>
          Paid on the form{' '}
          <a href={`/admin/collections/businesses/${paidWithId}`}>
            <strong>{`VD-${paidWithId}`}</strong>
            {paidForm?.name ? ` (${paidForm.name})` : ''}
          </a>
          , together with its other locations. The owner, price and payments below are that
          form&apos;s; change them there.
        </p>
      ) : null}
      <dl style={styles.list}>
        {rows.map(([label, value]) => (
          <div key={label} style={styles.row}>
            <dt style={styles.label}>{label}</dt>
            <dd style={styles.value}>{value}</dd>
          </div>
        ))}
      </dl>
      <div style={styles.photos}>
        <Picture label="Main photo" photo={hero} />
        <Picture label="Logo" photo={logo} />
      </div>
      {followUp ? <PhotoFollowUp missing={missing} /> : null}
    </section>
  )
}

function Picture({ label, photo }: { label: string; photo: Photo | null }) {
  return (
    <figure style={styles.figure}>
      {photo ? (
        // Plain <img>: a staff-only thumbnail from our own media route.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo.url} alt={photo.alt || label} style={styles.image} />
      ) : (
        <div style={styles.empty}>Not added</div>
      )}
      <figcaption style={styles.caption}>{label}</figcaption>
    </figure>
  )
}

const styles: Record<string, React.CSSProperties> = {
  wrap: {
    border: '1px solid var(--theme-elevation-150)',
    borderRadius: '8px',
    padding: 'var(--base)',
    margin: '0 0 var(--base)',
    background: 'var(--theme-elevation-0)',
  },
  list: { margin: 0, display: 'grid', gap: '0.35rem' },
  row: { display: 'grid', gridTemplateColumns: '9rem 1fr', gap: '0.75rem' },
  label: { color: 'var(--theme-elevation-700)', fontSize: '0.85rem' },
  value: { margin: 0, overflowWrap: 'anywhere' },
  photos: { display: 'flex', flexWrap: 'wrap', gap: 'var(--base)', marginTop: 'var(--base)' },
  figure: { margin: 0 },
  image: {
    display: 'block',
    maxWidth: '14rem',
    maxHeight: '10rem',
    borderRadius: '4px',
    border: '1px solid var(--theme-elevation-150)',
  },
  empty: {
    width: '10rem',
    height: '6rem',
    display: 'grid',
    placeItems: 'center',
    border: '1px dashed var(--theme-elevation-300)',
    borderRadius: '4px',
    color: 'var(--theme-elevation-600)',
    fontSize: '0.85rem',
  },
  caption: { marginTop: '0.25rem', fontSize: '0.8rem', color: 'var(--theme-elevation-700)' },
}
