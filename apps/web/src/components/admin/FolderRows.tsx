'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'

/**
 * The folders as rows, one listing per row, with a search that narrows them as
 * staff type (11 December 2026: cards in a grid were hard to scan, and the
 * search only worked after pressing Enter). Names are matched ignoring case
 * and accents; every word typed must appear.
 */
export interface FolderRow {
  id: number | null
  name: string
  href: string
  count: string
  latest: string
  waiting: string | null
}

const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function FolderRows({
  rows,
  initialQuery,
  noun,
}: {
  rows: FolderRow[]
  initialQuery: string
  noun: string
}) {
  const [query, setQuery] = useState(initialQuery)
  const shown = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean)
    if (words.length === 0) return rows
    return rows.filter((row) => {
      const name = fold(row.name)
      return words.every((word) => name.includes(word))
    })
  }, [rows, query])

  return (
    <div style={styles.wrap}>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Find a listing"
        aria-label="Find a listing"
        style={styles.input}
        autoFocus
      />
      <p style={styles.muted} aria-live="polite">
        {query.trim()
          ? `${shown.length} of ${rows.length} listings match "${query.trim()}".`
          : `${rows.length} listings.`}
      </p>
      {shown.length === 0 ? (
        <p style={styles.muted}>No listing matches. Check the spelling, or use fewer words.</p>
      ) : (
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Listing</th>
              <th style={styles.th}>{noun}</th>
              <th style={styles.th}>Latest</th>
              <th style={styles.th} aria-label="Open" />
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={String(row.id)} className="vd-folder-row">
                <td style={styles.td}>
                  <Link href={row.href} style={styles.name}>
                    {row.name}
                  </Link>
                  {row.waiting ? (
                    <span className="vd-pill vd-pill--warn" style={{ marginInlineStart: '0.5rem' }}>
                      {row.waiting}
                    </span>
                  ) : null}
                </td>
                <td style={styles.td}>{row.count}</td>
                <td style={styles.td}>{row.latest}</td>
                <td style={{ ...styles.td, textAlign: 'end' }}>
                  <Link href={row.href}>Open</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: '0.6rem' },
  input: {
    padding: '0.6rem 0.8rem',
    border: '1px solid var(--theme-elevation-250)',
    borderRadius: '4px',
    background: 'var(--theme-input-bg)',
    color: 'var(--theme-elevation-900)',
    width: '100%',
    maxWidth: '28rem',
    fontSize: '1rem',
  },
  muted: { margin: 0, fontSize: '0.8125rem', color: 'var(--theme-elevation-600)' },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: {
    textAlign: 'start',
    fontSize: '0.75rem',
    fontWeight: 600,
    color: 'var(--theme-elevation-600)',
    padding: '0.5rem 0.75rem',
    borderBottom: '1px solid var(--theme-elevation-150)',
  },
  td: {
    padding: '0.6rem 0.75rem',
    borderBottom: '1px solid var(--theme-elevation-100)',
    verticalAlign: 'middle',
  },
  name: { fontWeight: 600, color: 'var(--theme-elevation-900)', textDecoration: 'none' },
}
