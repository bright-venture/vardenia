import type { CollectionConfig, PayloadRequest } from 'payload'
import { DEFAULT_PLACEMENT, QR_PLACEMENTS, QR_TARGET_TYPES, TAXONOMY } from '@vardenia/core'
import { isAdmin, isAdminFieldLevel, isStaff } from '../access/index'
import { committedReason, protectPrintedCodes } from '../hooks/protectPrintedCodes'
import {
  revalidateQrCodesAfterChange,
  revalidateQrCodesAfterDelete,
} from '../hooks/revalidateQrCodes'
import { isUsableExternalUrl, normalizeExternalUrl } from '../lib/external-url'
import { allocateCode } from '../lib/allocate-code'

/**
 * A printed code is permanent; its destination is not.
 *
 * `code` is immutable after creation (enforced below). Everything else can be
 * re-pointed, which is what makes the print product durable: a restaurant that
 * rebrands keeps its code, and the 20,000 magazines already in circulation keep
 * working.
 */
/**
 * Where a code leads is fixed once it is printed.
 *
 * "Printed" is what the delete guard already means by it: assigned to an issue,
 * or scanned at least once. Before this, a printed code could be pointed at
 * another listing from the form, and every copy of the magazine in circulation
 * would send its readers to the wrong place with nothing on the page to say so.
 * A printed code is retired by unticking Active, never re-aimed.
 *
 * Field update access, so the admin shows the fields read-only and an API
 * write leaves them as they were. One exception: a printed code whose listing
 * is empty may be given one, which is how an orphaned code finds its listing
 * again. The importer and the relink pass overrideAccess and are unaffected.
 */
const destinationOpen = ({ doc }: { doc?: Record<string, unknown> }) =>
  !doc || committedReason(doc as never) === null

const listingOpen = ({ doc }: { doc?: Record<string, unknown> }) =>
  destinationOpen({ doc }) || !doc?.business

/**
 * Only an admin may aim a code at another website.
 *
 * Every other destination is a page of this site. An external address sends
 * whoever scans a printed code wherever it says, under Vardenia's name, so it
 * is the one destination a staff account could turn into a phishing link.
 */
type FieldArgs = Parameters<typeof isAdminFieldLevel>[0] & { doc?: Record<string, unknown> }
// No request means no signed-in admin; never a crash in the admin form.
const adminOnly = (args: FieldArgs) => Boolean(args?.req && isAdminFieldLevel(args))

/**
 * An issue, once set, is the admin's to change.
 *
 * Being given an issue is what makes a code permanent (see committedReason),
 * so clearing it was a way to unlock a printed code and re-aim it. Staff may
 * still give a code its issue; taking it away, or moving it, is admin-only.
 */
const issueEditable = (args: FieldArgs) => adminOnly(args) || !args.doc?.issue

/**
 * Switching a printed code off, or back on, is the admin's.
 *
 * Staff make and edit codes - every listing mints one, and the team prints its
 * own, like the shirts - and until a code is printed they may switch it off and
 * on freely. Once printed (given an issue, or scanned), unticking Active sends
 * every reader holding that paper to the "this has moved" page, which is the
 * one thing a code exists to prevent. That decision sits with whoever may also
 * delete codes.
 */
const activeEditable = (args: FieldArgs) => adminOnly(args) || destinationOpen(args)

/**
 * One code per listing for each place it is printed.
 *
 * A listing mints its own code when it is saved (hooks/ensureQrCode), which is
 * not obvious from the QR form. Two listings were created and then given a
 * code each by hand, and each ended up with two: the one the listing points
 * at and a stray beside it on the print sheet, which is the kind of decoy that
 * ends up printed. A second code on the same placement is refused, naming the
 * one that exists. Another placement - a window sticker, a shirt - is a
 * different code by design.
 *
 * Only when the listing is being set or changed, so an existing pair saved
 * before this rule can still be edited and cleaned up.
 */
async function oneCodePerListing(
  value: unknown,
  {
    req,
    id,
    operation,
    previousValue,
    siblingData,
  }: {
    req: PayloadRequest
    id?: number | string
    operation?: string
    previousValue?: unknown
    siblingData?: unknown
  },
): Promise<string | true> {
  const sibling = (siblingData ?? {}) as { targetType?: string; placement?: string }
  const listing = idOf(value)
  if (sibling.targetType !== 'business' || listing === null || !req?.payload) return true
  if (operation === 'update' && idOf(previousValue) === listing) return true

  const existing = await req.payload.find({
    collection: 'qr-codes',
    where: {
      and: [
        { business: { equals: listing } },
        { placement: { equals: sibling.placement ?? DEFAULT_PLACEMENT } },
        ...(id !== undefined && id !== null ? [{ id: { not_equals: id } }] : []),
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const code = existing.docs[0]?.code
  return code
    ? `This listing already has code ${code}, made automatically when the listing was saved. Use that one instead of making another.`
    : true
}

const idOf = (value: unknown): number | string | null => {
  if (typeof value === 'number' || typeof value === 'string') return value
  const nested =
    (value as { id?: unknown; value?: unknown } | null)?.id ??
    (value as { value?: unknown } | null)?.value
  return typeof nested === 'number' || typeof nested === 'string' ? nested : null
}

const PLACEMENT_LABELS: Record<(typeof QR_PLACEMENTS)[number], string> = {
  'magazine-page': 'Magazine page',
  't-shirt': 'T-shirt',
}

const TARGET_LABELS: Record<string, string> = {
  business: 'A listing',
  article: 'A magazine article',
  issue: 'A magazine issue',
  category: 'A category page',
  external: 'Another website',
  home: 'The Vardenia home page',
  'magazine-places': 'The magazine places page (for businesses)',
}

export const QrCodes: CollectionConfig = {
  slug: 'qr-codes',
  // Payload titles a collection from its slug, which gives "Qr Codes".
  labels: { singular: 'QR Code', plural: 'QR Codes' },
  admin: {
    // Can be grouped by listing in the list view (Group by, then Business), so
    // each listing's entries sit together. See the links on the admin home.
    groupBy: true,
    // Opens on one folder per listing; a folder is the normal list, filtered
    // to that listing. See components/admin/FolderListView.
    components: {
      views: { list: { Component: '/components/admin/FolderListView#FolderListView' } },
    },
    useAsTitle: 'code',
    // Where it goes, how much it is used, whether it is printed and still on.
    // Location is empty for magazine codes; it is the column that tells the
    // shirts apart in the "Not linked to a listing" folder.
    defaultColumns: ['code', 'business', 'location', 'scanCount', 'issue', 'active'],
    group: 'Directory',
  },
  access: {
    read: isStaff,
    create: isStaff,
    update: isStaff,
    delete: isAdmin,
  },
  hooks: {
    beforeDelete: [protectPrintedCodes],
    // The /g redirect caches each code's destination. Retargeting one has to
    // take effect on the next scan, not an hour later - see revalidateQrCodes.
    afterChange: [revalidateQrCodesAfterChange],
    afterDelete: [revalidateQrCodesAfterDelete],
  },
  fields: [
    {
      name: 'printable',
      type: 'ui',
      admin: { components: { Field: '/components/admin/QrPreview#QrPreview' } },
    },
    {
      name: 'code',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { readOnly: true, description: 'Immutable. This is what gets printed.' },
      /**
       * Minted here, when the create form is built.
       *
       * It has to happen this early rather than in a save hook. The field is
       * required *and* read-only, so the admin panel's own client-side check
       * refuses an empty one before any request leaves the browser - which is
       * exactly what happened the first time anyone tried to create a code by
       * hand: "This field is required" over a box nobody is allowed to type in.
       * Every code until then had been minted by ensureQrCode from a listing,
       * so the admin path had never been walked.
       *
       * Abandoning the form costs nothing. Nothing is written until save, and
       * the code space is 34 billion wide.
       */
      defaultValue: async ({ req }) => (req?.payload ? await allocateCode(req.payload) : undefined),
      hooks: {
        beforeChange: [
          async ({ value, originalDoc, operation, req }) => {
            // Immutable once it exists. This is the whole premise of the printed
            // product: the paper cannot be reissued, so the code cannot change.
            if (operation === 'update' && originalDoc?.code) return originalDoc.code
            if (value) return value

            /**
             * Nothing supplied. The admin panel cannot reach here because of the
             * default above, so this is the REST and local API path - a seed, a
             * script, or an integration - and it is worth serving rather than
             * rejecting.
             */
            const minted = req?.payload ? await allocateCode(req.payload) : null
            if (!minted) {
              throw new Error(
                'Could not allocate a unique QR code after several attempts. Nothing was saved.',
              )
            }
            return minted
          },
        ],
      },
    },
    {
      name: 'targetType',
      type: 'select',
      required: true,
      defaultValue: 'business',
      options: QR_TARGET_TYPES.map((value) => ({ label: TARGET_LABELS[value] ?? value, value })),
      access: { update: destinationOpen },
      // An external destination is admin-only; see adminOnly above.
      validate: (value: unknown, { req }: { req: FieldArgs['req'] }) =>
        value !== 'external' ||
        adminOnly({ req } as FieldArgs) ||
        'Only an admin can point a code at another website.',
      admin: {
        description:
          'What the code opens. Pick "The Vardenia home page" for a code on a cover, a card or a window sticker. Everything else needs the matching field below. Fixed once the code is printed (given an issue, or scanned): to stop a printed code, an admin unticks Active.',
      },
    },
    {
      name: 'business',
      label: 'Listing',
      type: 'relationship',
      relationTo: 'businesses',
      index: true,
      access: { update: listingOpen },
      admin: {
        condition: (data) => data?.targetType === 'business',
        description:
          'Every listing gets its code automatically when it is saved. Make one here only for a listing that has none.',
      },
      validate: oneCodePerListing,
    },
    {
      name: 'article',
      type: 'relationship',
      relationTo: 'articles',
      access: { update: destinationOpen },
      admin: { condition: (data) => data?.targetType === 'article' },
    },
    {
      name: 'category',
      type: 'select',
      access: { update: destinationOpen },
      options: TAXONOMY.map((entry) => ({ label: entry.en, value: entry.slug })),
      admin: {
        condition: (data) => data?.targetType === 'category',
        description: 'Opens the directory filtered to this category.',
      },
      validate: (value: unknown, { siblingData }: { siblingData?: { targetType?: string } }) => {
        if (siblingData?.targetType !== 'category') return true
        return value ? true : 'Pick a category, or the code will resolve to nothing.'
      },
    },
    {
      name: 'externalUrl',
      label: 'Web address',
      type: 'text',
      access: {
        create: adminOnly,
        update: (args) => adminOnly(args as FieldArgs) && destinationOpen(args),
      },
      admin: {
        condition: (data) => data?.targetType === 'external',
        description: 'Full web address. A bare domain like leroyal.com.lb is fine.',
      },
      /**
       * Validated because an unusable value here is unrecoverable once printed.
       * `Response.redirect` throws on anything that is not an absolute URL, and
       * a throw in the scan route is a 500 - so a domain typed without https://
       * used to turn a printed code into a hard error for every reader.
       */
      validate: (value: unknown, { siblingData }: { siblingData?: { targetType?: string } }) => {
        if (siblingData?.targetType !== 'external') return true
        if (!value) return 'Required when the target type is external.'
        return (
          isUsableExternalUrl(value) ||
          'Must be a reachable http(s) address, for example https://leroyal.com.lb/spa'
        )
      },
      hooks: {
        // Store the normalised form, so what resolves at scan time is exactly
        // what was checked at save time.
        beforeChange: [
          ({ value, siblingData }) =>
            (siblingData as { targetType?: string })?.targetType === 'external'
              ? (normalizeExternalUrl(value) ?? value)
              : value,
        ],
      },
    },
    {
      name: 'placement',
      type: 'select',
      required: true,
      defaultValue: DEFAULT_PLACEMENT,
      options: QR_PLACEMENTS.map((value) => ({ label: PLACEMENT_LABELS[value], value })),
      admin: {
        description:
          'Where the code is printed. Magazine page for every code in the magazine. T-shirt for a code printed on a shirt, which also asks where the shirt is.',
      },
    },
    /**
     * Where a shirt is, for a code printed on one.
     *
     * Only a t-shirt code has it: a magazine code already says where it is, by
     * its listing and its issue, so the field is hidden and ignored for those.
     * A label, not a destination - the scan still goes wherever the code points
     * - so it stays editable after printing. It is read at report time, not
     * copied onto each scan, so changing it relabels the scans already counted.
     */
    {
      name: 'location',
      type: 'text',
      admin: {
        condition: (data) => data?.placement === 't-shirt',
        description:
          'Where this shirt is worn or handed out, for example "Byblos old souk" or "Shirt 07, Beirut Marina". Shown on the print sheet and in the scan report.',
      },
      validate: (value: unknown, { siblingData }: { siblingData?: { placement?: string } }) => {
        if (siblingData?.placement !== 't-shirt') return true
        return typeof value === 'string' && value.trim().length > 0
          ? true
          : 'Say where this shirt is, so its scans can be told apart from the others.'
      },
      hooks: {
        // A magazine code never carries one, even if it was typed in before the
        // placement was changed back.
        beforeChange: [
          ({ value, siblingData }) =>
            (siblingData as { placement?: string })?.placement === 't-shirt'
              ? typeof value === 'string'
                ? value.trim()
                : value
              : null,
        ],
      },
    },
    {
      name: 'issue',
      type: 'relationship',
      relationTo: 'issues',
      access: { update: issueEditable },
      admin: {
        // Previously hidden unless placement was magazine-page, which combined
        // with a 'digital' default meant the field never appeared at all - so no
        // code was ever tied to an issue, and the print sheet had nothing to
        // filter on. It is the most important field here; it is always shown.
        description:
          'Which printed issue carries this code. Set it before the issue goes to press: it is what the print sheet filters on, and what marks the code as permanent.',
      },
    },
    {
      /**
       * The other issues printing this same code (30 November 2026). A listing
       * in All Lebanon is also in its regional edition with the same code, and
       * `issue` holds one issue: it stays the code's first issue (it is also
       * where an issue-type code leads, and the scan route reads it as one
       * column), and this lists the rest. The issue page's "Places in this
       * issue" and the print sheet's issue filter read both.
       */
      name: 'alsoPrintedIn',
      label: 'Also printed in',
      type: 'relationship',
      relationTo: 'issues',
      hasMany: true,
      admin: {
        description:
          'Other printed issues that carry this same code, for example the regional edition of a listing also in All Lebanon. Its listing shows under each of them on the issue page.',
      },
    },
    {
      name: 'active',
      type: 'checkbox',
      defaultValue: true,
      access: { update: activeEditable },
      admin: {
        components: { Cell: '/components/admin/ListCells#ActiveCell' },
        description:
          'Inactive codes land on a "this listing has moved" page rather than 404 - never delete a printed code. Once a code is printed (given an issue, or scanned), only an admin can switch it off or on.',
      },
    },
    {
      name: 'scanCount',
      label: 'Scans',
      type: 'number',
      defaultValue: 0,
      index: true,
      // Counted by the scan route in SQL, never typed in. Read-only in the admin
      // was not enough: through the API, staff could reset it to 0 and so
      // unlock a printed code (see committedReason). The import teardown
      // overrides access and still resets it.
      access: { create: () => false, update: () => false },
      admin: {
        readOnly: true,
        position: 'sidebar',
        description: 'Scans so far. Each one is listed under Reports, QR scans.',
      },
    },
  ],
}
