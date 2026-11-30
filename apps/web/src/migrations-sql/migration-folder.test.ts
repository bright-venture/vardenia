import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * `payload migrate` imports every .ts and .js file in src/migrations except
 * index (Payload's readMigrationFiles). A test file there imports Vitest
 * outside a test run and crashes the migrate step: the production deploy of
 * 30 November 2026 failed that way. Migration tests live here instead.
 */
describe('the migrations folder', () => {
  it('holds only migrations (and their index and .json snapshots)', () => {
    const files = readdirSync(new URL('../migrations/', import.meta.url))
    const strays = files.filter(
      (f) => f !== 'index.ts' && !/^\d{8}_\d{6}_[a-z0-9_]+\.(ts|json)$/.test(f),
    )
    expect(strays).toEqual([])
  })
})
