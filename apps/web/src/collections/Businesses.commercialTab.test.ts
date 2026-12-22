import { describe, expect, it } from 'vitest'
import { Businesses } from './Businesses'

/** The admin Commercial tab (22 December 2026): no sales owner, nothing read or wrote it. */

type Loose = { name?: string; fields?: Loose[]; tabs?: { fields: Loose[] }[] }
const all = (fields: Loose[]): Loose[] =>
  fields.flatMap((f) => [
    f,
    ...(f.fields ? all(f.fields) : []),
    ...(f.tabs ? f.tabs.flatMap((tab) => all(tab.fields)) : []),
  ])
const names = all(Businesses.fields as unknown as Loose[]).map((f) => f.name)

describe('Commercial tab', () => {
  it('has no sales owner any more', () => {
    expect(names).not.toContain('salesOwner')
  })

  it('keeps the rest of its fields', () => {
    for (const name of [
      'tier',
      'commission',
      'verified',
      'contractStartsAt',
      'contractEndsAt',
      'internalNotes',
      'importBatch',
    ]) {
      expect(names, name).toContain(name)
    }
  })
})
