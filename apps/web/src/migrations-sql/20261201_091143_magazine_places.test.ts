import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations/index'
import { MagazinePlaces } from '../collections/MagazinePlaces'
import { HISTORY_STEPS } from '../hooks/recordSubmissionHistory'

/**
 * Magazine places (1 December 2026): one table for the places a form
 * reserves, and one more history step. Additive: nothing that exists changes.
 */
const source = readFileSync(
  new URL('../migrations/20261201_091143_magazine_places.ts', import.meta.url),
  'utf8',
)
const [up, down] = source.split('export async function down') as [string, string]
const sqlOf = (part: string) => part.slice(part.indexOf('sql`')).replace(/--.*$/gm, '')

describe('migration 20261201_091143_magazine_places', () => {
  it('is registered right after the QR issues', () => {
    const names = migrations.map((m) => m.name)
    const at = names.indexOf('20261201_091143_magazine_places')
    expect(at).toBeGreaterThan(-1)
    expect(names[at - 1]).toBe('20261130_100000_qr_also_printed_in')
  })

  it('sets the lock timeout before any change, both ways', () => {
    for (const part of [up, down]) {
      const text = sqlOf(part)
      expect(text.indexOf("SET LOCAL lock_timeout = '5s'")).toBeGreaterThan(-1)
      expect(text.indexOf("SET LOCAL lock_timeout = '5s'")).toBeLessThan(
        text.search(/ALTER|CREATE|DROP|DO \$\$/),
      )
    }
  })

  it('creates the table with its keys, the unique (issue, number) index and row level security', () => {
    const text = sqlOf(up)
    expect(text).toContain('CREATE TABLE "payload"."magazine_places"')
    for (const column of [
      '"business_id" integer NOT NULL',
      '"issue_id" integer NOT NULL',
      '"listing_number" numeric',
      '"released_number" numeric',
      '"page_layout" "payload"."enum_magazine_places_page_layout" NOT NULL',
      '"price" numeric',
      '"description" varchar',
      '"photo_id" integer',
    ])
      expect(text).toContain(column)
    expect(text).toMatch(
      /CREATE UNIQUE INDEX "[^"]+" ON "payload"\."magazine_places" USING btree \("issue_id","listing_number"\)/,
    )
    expect(text).toContain('REFERENCES "payload"."businesses"("id")')
    expect(text).toContain('REFERENCES "payload"."issues"("id")')
    expect(text).toContain('ALTER TABLE "payload"."magazine_places" ENABLE ROW LEVEL SECURITY')
  })

  it('adds the place_removed history step, and only adds', () => {
    const text = sqlOf(up)
    expect(text).toContain(
      `ALTER TYPE "payload"."enum_businesses_submission_history_step" ADD VALUE IF NOT EXISTS 'place_removed'`,
    )
    expect(HISTORY_STEPS.map((s) => s.value)).toContain('place_removed')
  })

  it('is additive: it never drops, deletes, copies into or alters an existing column', () => {
    const text = sqlOf(up)
    // ("ON DELETE set null" on the foreign keys is not a delete.)
    expect(text).not.toMatch(/DROP |DELETE FROM|UPDATE "|INSERT INTO|TRUNCATE|ALTER COLUMN/)
    expect(text).not.toMatch(/ALTER TABLE "payload"\."businesses" /)
  })

  it('drops the table and its types on the way down', () => {
    const text = sqlOf(down)
    expect(text).toContain('DROP TABLE "payload"."magazine_places" CASCADE')
    expect(text).toContain('DROP TYPE "payload"."enum_magazine_places_page_layout"')
  })

  it('matches the collection: a unique (issue, listingNumber) index', () => {
    expect(MagazinePlaces.slug).toBe('magazine-places')
    expect(MagazinePlaces.indexes).toEqual([{ fields: ['issue', 'listingNumber'], unique: true }])
  })
})
