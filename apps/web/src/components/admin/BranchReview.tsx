'use client'

import { useEffect, useState } from 'react'
import { useDocumentInfo, useFormFields } from '@payloadcms/ui'
import { isBranchListing, isPaidBranch } from '../../lib/branch-kind'
import { RejectSubmission } from './RejectSubmission'

/**
 * The review of a partner's branch (brands and branches PRD, step 1, 11
 * December 2026), above the paid-form panels. A free branch shows only this:
 * where it came from, which brand it will join on publish, Reject with a
 * reason, and Payload's own Publish. A paid extra branch shows this too, and
 * the payment panel below it records the add-on payment before publishing.
 */

const idOf = (value: unknown): string | null => {
  if (typeof value === 'number' || typeof value === 'string')
    return value === '' ? null : String(value)
  const id = (value as { id?: unknown } | null)?.id
  return typeof id === 'number' || typeof id === 'string' ? String(id) : null
}

interface Source {
  id: number
  name?: string
  brand?: { id: number; name?: string } | number | null
}

const box: React.CSSProperties = {
  border: '1px solid var(--theme-elevation-150)',
  borderRadius: 6,
  padding: '12px 16px',
  marginBottom: 16,
}

export function BranchReview() {
  const { id } = useDocumentInfo()
  const branchOf = useFormFields(([fields]) => fields?.branchOf?.value)
  const brand = useFormFields(([fields]) => fields?.brand?.value)
  const issue = useFormFields(([fields]) => fields?.issue?.value)
  const plan = useFormFields(([fields]) => fields?.['submission.plan']?.value)
  const submittedAt = useFormFields(([fields]) => fields?.['submission.submittedAt']?.value)
  const published = useFormFields(([fields]) => fields?._status?.value === 'published')
  const doc = { branchOf, brand, issue, submission: { plan, submittedAt } }
  const branch = isBranchListing(doc)
  const sourceId = idOf(branchOf)
  const brandId = idOf(brand)

  const [source, setSource] = useState<Source | null>(null)
  const [brandName, setBrandName] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState(false)

  useEffect(() => {
    if (!sourceId) return
    let cancelled = false
    fetch(
      `/api/businesses/${encodeURIComponent(sourceId)}?depth=1&select[name]=true&select[brand]=true`,
      {
        credentials: 'same-origin',
      },
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((body: Source | null) => {
        if (!cancelled) setSource(body)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [sourceId])

  useEffect(() => {
    if (!brandId) return
    let cancelled = false
    fetch(`/api/brands/${encodeURIComponent(brandId)}?depth=0`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { name?: string } | null) => {
        if (!cancelled) setBrandName(body?.name ?? null)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [brandId])

  if (!branch || id === undefined || id === null) return null

  const sourceBrand =
    source?.brand && typeof source.brand === 'object' ? (source.brand.name ?? null) : null
  const paid = isPaidBranch(doc)

  let brandLine: string
  if (brandId) brandLine = `Joins the brand ${brandName ?? `#${brandId}`} (set on the General tab).`
  else if (sourceBrand)
    brandLine = `Joins the brand ${sourceBrand}, the brand of the place it came from.`
  else
    brandLine = `No brand yet. Publishing makes one from ${source?.name ?? 'the source listing'}'s name, unless a similar brand exists: you are then told which, and set Brand on the General tab.`

  return (
    <div style={box}>
      <h3 style={{ margin: '0 0 8px' }}>
        {paid ? 'Branch review: paid branch' : 'Branch review: free branch'}
      </h3>
      <p style={{ margin: '0 0 6px' }}>
        Added by its owner as a branch of{' '}
        {sourceId ? (
          <a href={`/admin/collections/businesses/${encodeURIComponent(sourceId)}`}>
            {source?.name ?? `listing #${sourceId}`}
          </a>
        ) : (
          'one of their places'
        )}
        .
      </p>
      <p style={{ margin: '0 0 6px' }}>{published ? 'Published.' : brandLine}</p>
      {!published ? (
        <p style={{ margin: '0 0 10px', color: 'var(--theme-elevation-600)' }}>
          {paid
            ? 'A paid branch: record the payment in the panel below, then publish. It runs a year, like a website listing.'
            : 'Free (added before 16 December 2026, when branches were free): no payment and no contract date. Add its opening hours and photos, then press Publish. The owner is emailed when it is live.'}
        </p>
      ) : null}
      {!paid && !published ? (
        rejecting ? (
          <RejectSubmission onCancel={() => setRejecting(false)} />
        ) : (
          <button type="button" onClick={() => setRejecting(true)}>
            Reject this branch
          </button>
        )
      ) : null}
    </div>
  )
}
