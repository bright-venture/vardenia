import { describe, expect, it } from 'vitest'
import { Businesses } from './Businesses'

/** The admin Classification tab (22 December 2026): editorial tags are gone, nothing read them. */

type Loose = { name?: string; fields?: Loose[]; tabs?: { fields: Loose[] }[] }
const all = (fields: Loose[]): Loose[] =>
  fields.flatMap((f) => [
    f,
    ...(f.fields ? all(f.fields) : []),
    ...(f.tabs ? f.tabs.flatMap((tab) => all(tab.fields)) : []),
  ])

describe('Classification tab', () => {
  it('has no editorial tags any more', () => {
    expect(
      all(Businesses.fields as unknown as Loose[]).find((f) => f.name === 'tags'),
    ).toBeUndefined()
  })
})
