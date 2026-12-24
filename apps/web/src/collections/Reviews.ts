import {
  revalidateReviewsAfterChange,
  revalidateReviewsAfterDelete,
} from '../hooks/revalidateReviews'
import type { Access, CollectionConfig, Where } from 'payload'
import { fixedOnceCreated, isAdmin, isStaff, isStaffFieldLevel, isStaffUser } from '../access/index'

/**
 * A customer's review of a listing: one per customer per listing.
 *
 * # Written by guests, approved by staff, shown to everyone
 *
 * A review is only ever created through the /reviews endpoint, which is the one
 * door: it proves the writer is a verified customer and, for a listing with
 * booking on, that they have a *completed* booking there (a walk-in listing needs
 * none), and refuses otherwise. So `create` is closed here - a generic REST
 * create would skip those checks and the one-review-per-listing rule.
 *
 * Every review lands as `pending` and shows to nobody until a staff member
 * publishes it. That is the curation the brand rests on, and the spam and abuse
 * gate: the bad review is caught before it is public, not hidden after.
 *
 * # What is public, and what is not
 *
 * `read` returns only published reviews to the public, all of them to staff.
 * `authorName` is a snapshot taken at submission (a first name and an initial),
 * so the display never joins the customers table and never exposes an address or
 * a full identity. The `customer` and `booking` relationships are the audit
 * trail - who wrote it, against which stay - and are staff-only at field level.
 */

const readReviews: Access = ({ req }) => {
  if (isStaffUser(req.user)) return true
  const published: Where = { status: { equals: 'published' } }
  return published
}

export const Reviews: CollectionConfig = {
  hooks: {
    // Moderation shows at once, not at the next hourly rebuild. hooks/revalidateReviews.
    afterChange: [revalidateReviewsAfterChange],
    afterDelete: [revalidateReviewsAfterDelete],
  },
  slug: 'reviews',
  admin: {
    // Can be grouped by listing in the list view (Group by, then Business), so
    // each listing's entries sit together. See the links on the admin home.
    groupBy: true,
    // Opens on one folder per listing; a folder is the normal list, filtered
    // to that listing. See components/admin/FolderListView.
    components: {
      views: { list: { Component: '/components/admin/FolderListView#FolderListView' } },
    },
    useAsTitle: 'authorName',
    // Not the listing first: the first column is the link that opens a row, and
    // a folder hides the Listing column (custom.css).
    defaultColumns: ['rating', 'business', 'status', 'authorName', 'createdAt'],
    group: 'Directory',
  },
  access: {
    read: readReviews,
    // The /reviews endpoint is the only writer, with overrideAccess. See its route.
    create: () => false,
    update: isStaff,
    delete: isAdmin,
  },
  fields: [
    {
      /**
       * The review as the reader will see it, with Publish and Reject. Nothing
       * stored; the buttons set status. See components/admin/ReviewCard.
       */
      name: 'reviewCard',
      type: 'ui',
      admin: { components: { Field: '/components/admin/ReviewCard#ReviewCard' } },
    },
    {
      name: 'business',
      label: 'Listing',
      type: 'relationship',
      relationTo: 'businesses',
      required: true,
      index: true,
      // A review is about the place the guest booked. Moving it would put their
      // words on another listing.
      access: { update: fixedOnceCreated },
      admin: { position: 'sidebar' },
    },
    // The guest's score. Staff approve or reject a review; they never re-score it.
    {
      name: 'rating',
      type: 'number',
      required: true,
      min: 1,
      max: 5,
      access: { update: fixedOnceCreated },
      admin: { components: { Cell: '/components/admin/ListCells#StarsCell' }, position: 'sidebar' },
    },
    /*
     * Still editable, for one reason only: taking out a phone number or a name
     * the guest should not have written. Anything else is a reason to reject.
     * Closed by default, because the card above is where the words are read.
     */
    {
      type: 'collapsible',
      label: 'Edit the wording (only to remove personal details)',
      admin: { initCollapsed: true },
      fields: [
        { name: 'title', type: 'text' },
        {
          name: 'body',
          label: 'Message',
          type: 'textarea',
          required: true,
          admin: {
            description:
              'Change only to remove personal details, like a phone number. If the review is not acceptable, reject it instead.',
          },
        },
      ],
    },
    {
      /**
       * The name shown on the review: a first name and an initial, snapshotted
       * when it was written. Stored rather than joined so the public read never
       * touches the customers table.
       */
      name: 'authorName',
      type: 'text',
      required: true,
      access: { update: fixedOnceCreated },
      admin: { position: 'sidebar' },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      index: true,
      defaultValue: 'pending',
      options: [
        { label: 'Pending', value: 'pending' },
        { label: 'Published', value: 'published' },
        { label: 'Rejected', value: 'rejected' },
      ],
      admin: {
        position: 'sidebar',
        description: 'Set with Publish or Reject on the review, then Save.',
      },
    },
    {
      // The audit trail: staff-only, so a public read cannot map a review back to
      // an account.
      name: 'customer',
      type: 'relationship',
      relationTo: 'customers',
      access: { read: isStaffFieldLevel, update: fixedOnceCreated },
      admin: {
        description:
          'The guest who wrote it, filled in automatically. Empty only for a review added by hand, such as test data.',
      },
    },
    {
      name: 'booking',
      type: 'relationship',
      relationTo: 'bookings',
      access: { read: isStaffFieldLevel, update: fixedOnceCreated },
      admin: {
        description:
          'The completed booking that allowed the review, filled in automatically. Empty for a review of a walk-in listing (no booking needed) and for one added by hand.',
      },
    },
  ],
}
