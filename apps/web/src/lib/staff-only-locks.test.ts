import { describe, expect, it } from 'vitest'
import type { SanitizedConfig } from 'payload'
import { LOCKED_DOCUMENTS_SLUG, staffOnlyLocks } from './staff-only-locks'

/** Security audit, 16 December 2026: any signed-in account could read and change edit locks. */
const open = () => true
const configWith = () =>
  ({
    collections: [
      { slug: 'businesses', access: { read: open } },
      {
        slug: LOCKED_DOCUMENTS_SLUG,
        access: { read: open, create: open, update: open, delete: open },
      },
    ],
  }) as unknown as SanitizedConfig

const ctx = (user: unknown) => ({ req: { user } }) as never

describe('staffOnlyLocks', () => {
  it('lets only staff read, create, update or delete edit locks', () => {
    const config = staffOnlyLocks(configWith())
    const access = config.collections.find((c) => c.slug === LOCKED_DOCUMENTS_SLUG)!.access
    for (const op of ['read', 'create', 'update', 'delete'] as const) {
      const rule = access[op] as (args: never) => unknown
      expect(rule(ctx(null)), op).toBe(false)
      expect(rule(ctx({ id: 4, collection: 'customers' })), op).toBe(false)
      expect(rule(ctx({ id: 5, collection: 'business-users', businesses: [7] })), op).toBe(false)
      expect(rule(ctx({ id: 2, collection: 'users', roles: ['staff'] })), op).toBe(true)
    }
  })

  it('leaves every other collection alone', () => {
    const config = staffOnlyLocks(configWith())
    expect(config.collections[0]!.access.read).toBe(open)
  })

  it('fails loudly if Payload stops adding the collection', () => {
    expect(() => staffOnlyLocks({ collections: [] } as unknown as SanitizedConfig)).toThrow()
  })
})
