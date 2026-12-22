'use client'

import { useEffect, useState } from 'react'
import { useDocumentInfo, useField, useFormFields, useFormModified } from '@payloadcms/ui'
import type { SuggestedBrand } from '../../lib/brand-suggestion'

/**
 * "Looks like Burger King" on an unpublished listing with no brand (22
 * December 2026): the team adds it to that brand, or says it is a different
 * business and it gets a brand of its own. Either button only fills the Brand
 * field; saving or publishing keeps it. Without a choice the publish stops
 * (hooks/brandBranchOnPublish).
 */

const box: React.CSSProperties = {
  border: '1px solid var(--theme-warning-500)',
  borderRadius: 6,
  padding: '12px 16px',
  marginBottom: 16,
}
const muted: React.CSSProperties = { margin: '0 0 10px', color: 'var(--theme-elevation-600)' }

export function BrandSuggestion() {
  const { id, savedDocumentData } = useDocumentInfo()
  const modified = useFormModified()
  const { value: brand, setValue } = useField<number | string | null>({ path: 'brand' })
  // The saved status, not the form's: staff set Status to Published before the
  // save is refused, and still need the box then (22 December 2026).
  const published = savedDocumentData?._status === 'published'
  const status = useFormFields(([fields]) => fields?.['submission.status']?.value)
  const [brands, setBrands] = useState<SuggestedBrand[]>([])
  const [chosen, setChosen] = useState<{ id: number; name: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const off = id === undefined || id === null || published || status === 'rejected'

  useEffect(() => {
    if (off) return
    let cancelled = false
    fetch(`/api/brand-suggestions?listing=${encodeURIComponent(String(id))}`, {
      credentials: 'same-origin',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { brands?: SuggestedBrand[] } | null) => {
        if (!cancelled) setBrands(body?.brands ?? [])
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [id, off])

  if (off || brands.length === 0) return null

  const choose = (next: { id: number; name: string }) => {
    setChosen(next)
    setProblem(null)
    setValue(next.id)
  }

  async function separate() {
    if (
      !window.confirm(
        'Create a separate brand for this listing? Do this only when it is a different business with the same name.',
      )
    ) {
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      const response = await fetch('/api/separate-brand', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ listingId: Number(id) }),
      })
      const body = (await response.json().catch(() => null)) as {
        brand?: { id: number; name: string }
        error?: string
      } | null
      if (response.ok && body?.brand) choose(body.brand)
      else setProblem(body?.error ?? 'The brand could not be created. Try again.')
    } catch {
      setProblem('The brand could not be created. Try again.')
    } finally {
      setBusy(false)
    }
  }

  if (brand !== null && brand !== undefined && brand !== '') {
    // Chosen here, or by hand on the Classification tab.
    // Nothing left to say once it is saved.
    if (!chosen || String(chosen.id) !== String(brand) || !modified) return null
    return (
      <div style={box} role="status">
        <h3 style={{ margin: '0 0 8px' }}>Brand: {chosen.name}</h3>
        <p style={muted}>
          Not saved yet. Publish or save the listing to keep it. If the brand has other listings and
          this one has only the brand&apos;s name, its town is added to the name on publish.
        </p>
        <button
          type="button"
          onClick={() => {
            setChosen(null)
            setValue(null)
          }}
        >
          Undo
        </button>
      </div>
    )
  }

  return (
    <div style={box}>
      <h3 style={{ margin: '0 0 8px' }}>Which brand is this?</h3>
      <p style={muted}>
        A brand with a similar name exists. Choose before publishing: add this listing to it only if
        it is the same business.
      </p>
      {brands.map((option) => (
        <div key={option.id} style={{ marginBottom: 12 }}>
          <p style={{ margin: '0 0 4px' }}>
            Looks like{' '}
            <a href={`/admin/collections/brands/${option.id}`} target="_blank" rel="noreferrer">
              <strong>{option.name}</strong>
            </a>{' '}
            (
            {option.listings.length === 0
              ? 'no listings yet'
              : `${option.listings.length} ${option.listings.length === 1 ? 'listing' : 'listings'}: ${option.listings
                  .map((listing) => listing.place || listing.name)
                  .join(', ')}`}
            )
          </p>
          <p style={{ ...muted, marginBottom: 6 }}>
            {option.sameOwner
              ? 'Same owner email as one of its listings.'
              : 'Different owner email. A franchise can have a different owner for each branch, so check with the owner.'}
          </p>
          {option.full ? (
            <p style={muted}>This brand already holds the most listings one brand can.</p>
          ) : (
            <button type="button" disabled={busy} onClick={() => choose(option)}>
              Add to {option.name}
            </button>
          )}
        </div>
      ))}
      <button type="button" disabled={busy} onClick={() => void separate()}>
        {busy ? 'Creating...' : "It's a different business"}
      </button>
      {problem ? (
        <p role="alert" style={{ color: 'var(--theme-error-500)', margin: '8px 0 0' }}>
          {problem}
        </p>
      ) : null}
    </div>
  )
}
