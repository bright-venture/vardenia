import type { Access } from 'payload'
import { isStaffUser } from './index'

/**
 * Who may read a magazine PDF's record.
 *
 * It was everyone, so /api/editions listed every PDF in the library with its
 * public address as soon as it was uploaded, including an issue uploaded ahead
 * of its release (security audit, 16 December 2026). Now staff see them all;
 * everyone else sees only a PDF attached to an issue whose "Published on" date
 * has come. The issue pages and the reader (app/read/issue) read through this
 * rule, so an issue's PDF appears on the site on its date and not before.
 *
 * The file itself is in a public bucket under the name the browser uploaded it
 * with (the upload goes straight to storage, collections/Editions), so this
 * hides the address, not the file: a PDF uploaded early under a guessable name
 * can still be fetched by someone who guesses it.
 */
export const editionsRead: Access = async ({ req }) => {
  if (isStaffUser(req.user)) return true
  const released = await req.payload.find({
    collection: 'issues',
    where: {
      and: [
        { digitalEdition: { exists: true } },
        { publishedAt: { less_than_equal: new Date().toISOString() } },
      ],
    },
    select: { digitalEdition: true },
    depth: 0,
    limit: 500,
    pagination: false,
    overrideAccess: true,
    req,
  })
  const ids = released.docs
    .map((issue) => {
      const edition = (issue as { digitalEdition?: unknown }).digitalEdition
      return typeof edition === 'object' && edition !== null
        ? (edition as { id?: unknown }).id
        : edition
    })
    .filter((id): id is number | string => typeof id === 'number' || typeof id === 'string')
  // No released PDF: match nothing rather than everything.
  return { id: { in: ids.length ? ids : [0] } }
}
