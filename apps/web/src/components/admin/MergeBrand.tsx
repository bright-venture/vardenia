'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useDocumentInfo } from '@payloadcms/ui'

/**
 * Merge this brand into another (brands and branches PRD, step 4, 11 December
 * 2026), for two franchisees who each started the same restaurant group. Every
 * listing moves to the chosen brand, this brand's address forwards there, and
 * this brand is deleted. POST /api/merge-brand (lib/brand-merge).
 */

interface Option {
  id: number
  name: string
}

export function MergeBrand() {
  const { id } = useDocumentInfo()
  const router = useRouter()
  const [options, setOptions] = useState<Option[]>([])
  const [into, setInto] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    if (id === undefined || id === null) return
    let cancelled = false
    fetch('/api/brands?limit=500&depth=0&sort=name&select[name]=true', {
      credentials: 'same-origin',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((body: { docs?: { id: number; name?: string }[] } | null) => {
        if (cancelled || !body?.docs) return
        setOptions(
          body.docs
            .filter((doc) => String(doc.id) !== String(id))
            .map((doc) => ({ id: doc.id, name: doc.name ?? `#${doc.id}` })),
        )
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [id])

  if (id === undefined || id === null) return null

  async function merge() {
    const target = options.find((o) => String(o.id) === into)
    if (!target) return
    if (
      !window.confirm(
        `Move every listing of this brand to ${target.name}, forward this brand's address there, and delete this brand? This cannot be undone.`,
      )
    ) {
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      const response = await fetch('/api/merge-brand', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ fromId: Number(id), intoId: target.id }),
      })
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean
        error?: string
        into?: { id: number }
      } | null
      if (response.ok && body?.ok && body.into) {
        router.push(`/admin/collections/brands/${body.into.id}`)
        return
      }
      setProblem(body?.error ?? 'The merge failed; nothing was changed.')
    } catch {
      setProblem('The merge failed; nothing was changed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ marginBottom: 24 }}>
      <label
        htmlFor="merge-brand-into"
        style={{ display: 'block', fontWeight: 600, marginBottom: 6 }}
      >
        Merge into another brand
      </label>
      <p style={{ margin: '0 0 8px', color: 'var(--theme-elevation-600)', fontSize: 13 }}>
        For the same restaurant group added twice. Its listings move to the chosen brand.
      </p>
      <select
        id="merge-brand-into"
        value={into}
        onChange={(e) => setInto(e.target.value)}
        style={{ width: '100%', marginBottom: 8 }}
      >
        <option value="">Choose a brand</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
      <button type="button" disabled={!into || busy} onClick={() => void merge()}>
        {busy ? 'Merging...' : 'Merge'}
      </button>
      {problem ? (
        <p role="alert" style={{ color: 'var(--theme-error-500)', marginTop: 8 }}>
          {problem}
        </p>
      ) : null}
    </div>
  )
}
