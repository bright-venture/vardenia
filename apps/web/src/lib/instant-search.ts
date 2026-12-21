// Client-safe: only lib/search-text, which has no imports.
import { SIMILARITY_THRESHOLD, bestFieldScore } from './search-text'

/**
 * Instant search in the browser (21 December 2026): the rows of the search
 * index (lib/search-index) ranked for what the reader has typed so far, with the
 * server search's matching (lib/search-text), so the two agree.
 */

/** One row of the search index (lib/search-index), with short keys to keep it small. */
export interface SearchRow {
  /** The name matched on (the listing's own name). */
  n: string
  /** The tagline, also matched on. */
  t?: string
  /** The name shown: the brand's for a brand's branch. */
  d?: string
  /** Where the result opens, without the locale prefix. */
  h: string
  /** The line under the name: town or region, or the brand's branch count. */
  p?: string
  /** The brand group: one result per group. */
  g?: string
}

/** Two letters, as the server search. */
export const INSTANT_MIN = 2

/** The best matches, best first, one per brand; equal matches keep the index order. */
export function rankRows(rows: readonly SearchRow[], raw: string, limit = 6): SearchRow[] {
  const query = raw.replace(/\s+/g, ' ').trim().slice(0, 80)
  if (query.length < INSTANT_MIN) return []
  const scored = rows
    .map((row, index) => ({ row, index, score: bestFieldScore(query, [row.n, row.t]) }))
    .filter((entry) => entry.score >= SIMILARITY_THRESHOLD)
    .sort((a, b) => b.score - a.score || a.index - b.index)
  const seen = new Set<string>()
  const out: SearchRow[] = []
  for (const { row } of scored) {
    if (row.g) {
      if (seen.has(row.g)) continue
      seen.add(row.g)
    }
    out.push(row)
    if (out.length === limit) break
  }
  return out
}
