import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { migrations } from '../migrations/index'

/**
 * How a business pays Vardenia (28 November 2026): one enum and one nullable
 * column on businesses, the lock timeout first, and `down` removes both.
 */
const source = readFileSync(
  new URL('../migrations/20261128_100000_pay_vardenia_method.ts', import.meta.url),
  'utf8',
)
const [up, down] = source.split('export async function down') as [string, string]
const sqlOf = (part: string) => part.slice(part.indexOf('sql`')).replace(/--.*$/gm, '')

describe('migration 20261128_100000_pay_vardenia_method', () => {
  it('is registered last, after the page design drop', () => {
    const names = migrations.map((m) => m.name)
    expect(names.at(-1)).toBe('20261128_100000_pay_vardenia_method')
    expect(names.at(-2)).toBe('20261127_120000_drop_page_template')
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

  it('adds the type with Whish and cash, then a nullable column with no default', () => {
    const text = sqlOf(up)
    expect(text).toContain("AS ENUM('whish', 'cash')")
    expect(text).toContain('ADD COLUMN IF NOT EXISTS "submission_payment_method"')
    expect(text).not.toMatch(/NOT NULL|DEFAULT/)
    expect(text.indexOf('CREATE TYPE')).toBeLessThan(text.indexOf('ADD COLUMN'))
  })

  it('drops the column, then the type, on down', () => {
    const text = sqlOf(down)
    const column = text.indexOf('DROP COLUMN IF EXISTS "submission_payment_method"')
    expect(column).toBeGreaterThan(-1)
    expect(text.indexOf('DROP TYPE IF EXISTS')).toBeGreaterThan(column)
  })
})
