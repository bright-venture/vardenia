import type { CollectionConfig } from 'payload'

/**
 * The phone upload session of the Magazine Places form: a business owner scans
 * a QR code and sends the logo and the main photo from their phone.
 *
 * The token is the secret in the QR link. Only its SHA-256 hash is stored, so a
 * database read never yields a usable link.
 *
 * Closed to everyone, staff included, like rate-limits: the services in lib
 * read and write it with `overrideAccess` (the Local API), and there is no
 * public or admin API for it. Hidden from the admin navigation.
 *
 * Since 2 December 2026 a session is opened before any listing exists: the
 * photos wait on it (`logo`, `hero`), and the listing is created, with them,
 * only when the owner presses Submit on the last step (lib/place-submission
 * submitPlaceSubmission). A session made before then still points at its draft.
 */
export const PlaceUploadSessions: CollectionConfig = {
  slug: 'place-upload-sessions',
  labels: { singular: 'Place Upload Session', plural: 'Place Upload Sessions' },
  admin: { hidden: true, useAsTitle: 'id' },
  access: {
    read: () => false,
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  fields: [
    { name: 'tokenHash', type: 'text', required: true, unique: true, index: true },
    {
      // 'form': the QR session of the form itself (idle time-out, 24 hours at
      // most). 'later': the link emailed when the owner chose "I'll add photos
      // later" (4 December 2026): works for PHOTO_LINK_DAYS with no idle
      // time-out, on a form already sent (lib/place-photo-later). Empty on
      // rows made before then, which are all form sessions.
      name: 'purpose',
      type: 'select',
      options: [
        { label: 'Form', value: 'form' },
        { label: 'Photos later', value: 'later' },
      ],
      defaultValue: 'form',
      index: true,
    },
    {
      // Empty until Submit creates the listing; then the listing these photos
      // and this form became.
      name: 'business',
      type: 'relationship',
      relationTo: 'businesses',
      index: true,
    },
    // The photos sent before the listing exists, moved onto it at Submit.
    { name: 'logo', type: 'relationship', relationTo: 'media' },
    { name: 'hero', type: 'relationship', relationTo: 'media' },
    { name: 'expiresAt', type: 'date', required: true, index: true },
    { name: 'logoReceived', type: 'checkbox', defaultValue: false },
    { name: 'heroReceived', type: 'checkbox', defaultValue: false },
    { name: 'closedAt', type: 'date' },
    // The media rows THIS session created (a JSON array of ids), so abandon
    // deletes exactly those and never a library image staff attached.
    { name: 'mediaIds', type: 'json' },
  ],
}
