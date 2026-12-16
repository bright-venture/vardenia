import type { CollectionConfig } from 'payload'
import { QR_PLACEMENTS } from '@vardenia/core'
import { isAdmin, isStaff } from '../access/index'

/**
 * Append-only scan log. This table is the evidence behind every renewal
 * conversation: "your window decal drove 1,240 scans and 300 direction taps
 * last quarter."
 *
 * Deliberately coarse. We store city and country, never precise coordinates,
 * and no device identifier - a tourism guide has no business building a
 * location history of its readers, and GDPR applies to the European audience
 * this platform is explicitly courting.
 *
 * At volume this moves to a columnar store (see docs/adr/0004). The collection
 * boundary is drawn here so that migration touches one file.
 */
export const ScanEvents: CollectionConfig = {
  slug: 'scan-events',
  labels: { singular: 'QR scan', plural: 'QR scans' },
  admin: {
    useAsTitle: 'code',
    // The listing first: a code on its own means nothing to the team reading
    // this (9 November 2026). Newest scan at the top.
    defaultColumns: ['business', 'code', 'scannedAt', 'city', 'country', 'platform'],
    group: 'Reports',
    description:
      'Every scan of a printed code, one by one, newest first. To see one listing only, use Filters, then Listing. For totals per listing: the Scans column in QR codes, the QR scans count on each listing (Activity tab), or the Scan report on the admin home page.',
  },
  defaultSort: '-scannedAt',
  access: {
    read: isStaff,
    // Only the redirect route writes here, using local (server-side) API access.
    create: () => false,
    update: () => false,
    delete: isAdmin,
  },
  timestamps: false,
  fields: [
    { name: 'code', type: 'text', required: true, index: true },
    {
      name: 'qrCode',
      type: 'relationship',
      relationTo: 'qr-codes',
      index: true,
    },
    {
      name: 'business',
      label: 'Listing',
      type: 'relationship',
      relationTo: 'businesses',
      index: true,
      admin: {
        description: 'Denormalised so advertiser analytics need no join.',
        // A scan of a code that is not a listing's (the home page code on a
        // cover) says where the code opens instead of "<No Listing>".
        components: { Cell: '/components/admin/ScanCells#ScanListingCell' },
      },
    },
    { name: 'scannedAt', type: 'date', required: true, index: true },
    {
      name: 'placement',
      type: 'select',
      options: QR_PLACEMENTS.map((value) => ({ label: value, value })),
      index: true,
    },
    { name: 'city', type: 'text' },
    { name: 'country', type: 'text', index: true },
    {
      name: 'platform',
      type: 'select',
      options: ['ios', 'android', 'web', 'unknown'].map((value) => ({ label: value, value })),
    },
    {
      name: 'isDirectScan',
      type: 'checkbox',
      defaultValue: true,
      admin: {
        description:
          'False when the link was shared onward rather than scanned off a printed surface.',
      },
    },
  ],
}
