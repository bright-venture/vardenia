import type { SanitizedConfig } from 'payload'
import { isStaff } from '../access'

/**
 * Payload's built-in "who is editing this" collection, staff only.
 *
 * Payload adds `payload-locked-documents` itself, after our collections, with
 * every operation open to any signed-in account. So a customer or a partner
 * could call /api/payload-locked-documents and see which bookings and
 * listings staff were editing, and by whom, or delete the locks and create
 * fake ones (security audit, 16 December 2026).
 *
 * The collection only exists once the config is sanitized, so the access is
 * replaced on the built config. Payload's own lock checks
 * (checkDocumentLockStatus) read and clear locks through the database adapter,
 * not through access, so editing still locks and unlocks as before.
 */
export const LOCKED_DOCUMENTS_SLUG = 'payload-locked-documents'

export function staffOnlyLocks(config: SanitizedConfig): SanitizedConfig {
  const locks = config.collections.find((c) => c.slug === LOCKED_DOCUMENTS_SLUG)
  if (!locks) throw new Error(`${LOCKED_DOCUMENTS_SLUG} is missing from the Payload config`)
  locks.access = {
    ...locks.access,
    read: isStaff,
    create: isStaff,
    update: isStaff,
    delete: isStaff,
  }
  return config
}
