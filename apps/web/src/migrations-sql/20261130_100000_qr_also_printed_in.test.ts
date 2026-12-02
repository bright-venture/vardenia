import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations/index'
import { QrCodes } from '../collections/QrCodes'

/**
 * "Also printed in" on QR codes (30 November 2026): one has-many relationship
 * to issues, stored as Payload stores one (qr_codes_rels). Additive: the
 * code's own issue_id, which the scan route reads, is not touched.
 */
const source = readFileSync(
  new URL('../migrations/20261130_100000_qr_also_printed_in.ts', import.meta.url),
  'utf8',
)
const [up, down] = source.split('export async function down') as [string, string]
const sqlOf = (part: string) => part.slice(part.indexOf('sql`')).replace(/--.*$/gm, '')

describe('migration 20261130_100000_qr_also_printed_in', () => {
  it('is registered right after the pay method', () => {
    const names = migrations.map((m) => m.name)
    const at = names.indexOf('20261130_100000_qr_also_printed_in')
    expect(at).toBeGreaterThan(-1)
    expect(names[at - 1]).toBe('20261128_100000_pay_vardenia_method')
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

  it('creates the links table with both foreign keys, its indexes and row level security', () => {
    const text = sqlOf(up)
    expect(text).toContain('CREATE TABLE IF NOT EXISTS "payload"."qr_codes_rels"')
    for (const column of [
      '"order" integer',
      '"parent_id" integer NOT NULL',
      '"path" varchar NOT NULL',
      '"issues_id" integer',
    ])
      expect(text).toContain(column)
    expect(text).toContain('REFERENCES "payload"."qr_codes"("id") ON DELETE cascade')
    expect(text).toContain('REFERENCES "payload"."issues"("id") ON DELETE cascade')
    for (const index of ['order', 'parent', 'path', 'issues_id'])
      expect(text).toContain(`CREATE INDEX IF NOT EXISTS "qr_codes_rels_${index}_idx"`)
    expect(text).toContain('ALTER TABLE "payload"."qr_codes_rels" ENABLE ROW LEVEL SECURITY')
  })

  it('is additive: it never alters, copies into or drops anything that exists', () => {
    const text = sqlOf(up)
    // ("ON DELETE cascade" on the foreign keys is not a delete.)
    expect(text).not.toMatch(
      /DROP |DELETE FROM|UPDATE "|INSERT INTO|ALTER TABLE "payload"\."qr_codes" |TRUNCATE/,
    )
    expect(text).not.toContain('issue_id')
  })

  it('drops only its own table on the way down', () => {
    expect(sqlOf(down)).toContain('DROP TABLE IF EXISTS "payload"."qr_codes_rels" CASCADE')
    expect(sqlOf(down)).not.toMatch(/qr_codes"/)
  })

  it('matches the field it stores: a has-many relationship to issues named alsoPrintedIn', () => {
    const field = QrCodes.fields.find((f) => 'name' in f && f.name === 'alsoPrintedIn') as
      { type: string; relationTo: string; hasMany?: boolean } | undefined
    expect(field).toMatchObject({ type: 'relationship', relationTo: 'issues', hasMany: true })
    // The code's own issue stays a single relationship (the scan route reads it as a column).
    const issue = QrCodes.fields.find((f) => 'name' in f && f.name === 'issue') as
      { hasMany?: boolean } | undefined
    expect(issue?.hasMany).toBeUndefined()
  })
})
