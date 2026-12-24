import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations'

/**
 * `payload migrate` imports every .ts and .js file in src/migrations except
 * index (Payload's readMigrationFiles). A test file there imports Vitest
 * outside a test run and crashes the migrate step: the production deploy of
 * 30 November 2026 failed that way. Migration tests live here instead.
 */
const files = readdirSync(new URL('../migrations/', import.meta.url))
const migrationFiles = files.filter((f) => f.endsWith('.ts') && f !== 'index.ts')
const fileNames = migrationFiles.map((f) => f.replace(/\.ts$/, ''))

describe('the migrations folder', () => {
  it('holds only migrations (and their index and .json snapshots)', () => {
    const strays = files.filter(
      (f) => f !== 'index.ts' && !/^\d{8}_\d{6}_[a-z0-9_]+\.(ts|json)$/.test(f),
    )
    expect(strays).toEqual([])
  })

  /**
   * A migration file that is not in index.ts is never run, on any database,
   * and nothing says so: the code that needs it just fails on a missing column.
   * A registration without a file fails the whole build.
   */
  it('registers every migration file, and every registration has its file', () => {
    const registered = migrations.map((m) => m.name)
    expect(fileNames.filter((name) => !registered.includes(name))).toEqual([])
    expect(registered.filter((name) => !fileNames.includes(name))).toEqual([])
  })

  it('registers each migration once', () => {
    const registered = migrations.map((m) => m.name)
    expect(registered.filter((name, i) => registered.indexOf(name) !== i)).toEqual([])
  })

  /**
   * Two migrations with the same timestamp prefix run in alphabetical order of
   * their names, not in the order anyone meant: nothing is wrong until one
   * depends on the other. These prefixes were shared before this guard
   * existed and are already applied everywhere, so they cannot be renamed.
   * Any other shared prefix is a new mistake: give the later migration a later
   * timestamp.
   */
  it('does not add a new migration with an already used timestamp', () => {
    const KNOWN_SHARED = [
      '20261126_100000',
      '20261208_100000',
      '20261210_110000',
      '20261214_120000',
      // function_search_path and guest_prices_amenities, both applied before
      // the clash was seen (15 December 2026).
      '20261215_100000',
      // last_booking_and_closing_times and brand_kind, written the same day by
      // two people and both applied before the clash was seen (22 December 2026).
      // Neither depends on the other.
      '20261222_160000',
    ]
    const prefixes = fileNames.map((name) => name.slice(0, 15))
    const shared = [...new Set(prefixes.filter((p, i) => prefixes.indexOf(p) !== i))]
    expect(shared.filter((p) => !KNOWN_SHARED.includes(p))).toEqual([])
  })

  it('keeps the shared timestamps to the ones already applied (no third migration joins them)', () => {
    const KNOWN_COUNTS: Record<string, number> = {
      '20261126_100000': 2,
      '20261208_100000': 2,
      '20261210_110000': 2,
      '20261214_120000': 3,
      '20261215_100000': 2,
      '20261222_160000': 2,
    }
    for (const [prefix, count] of Object.entries(KNOWN_COUNTS)) {
      expect(fileNames.filter((n) => n.startsWith(prefix)).length, prefix).toBe(count)
    }
  })
})
