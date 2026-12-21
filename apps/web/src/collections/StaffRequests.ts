import {
  APIError,
  type Access,
  type CollectionBeforeChangeHook,
  type CollectionConfig,
} from 'payload'
import { isStaff, isStaffFieldLevel, isStaffUser } from '../access/index'
import { notifyTeamOfStaffRequest } from '../hooks/notifyTeamOfStaffRequest'
import { notifyStaffRequestChange } from '../hooks/notifyStaffRequestChange'
import { EVENT_TYPES, EVENT_TYPE_LABELS } from '../lib/staff-request-event-types'

/**
 * Requests for hostesses or waiters, from the Event Staff section (18 November
 * 2026), and since 14 December 2026 for a wedding planner, from the Weddings
 * page (lib/staff-request-roles): same flow, plus the couple's names and budget.
 *
 * Event Staff has no listings: a signed-in guest fills in a form and the
 * Vardenia team answers. Created only through POST /booking/staff-request,
 * which takes the guest from the session; the team works the request here,
 * moving its status from New to Contacted, then Confirmed or Declined. The
 * guest is emailed when it becomes Confirmed or Declined, and may cancel it
 * from their account while it is New or Contacted (10 December 2026,
 * docs/EVENT-STAFF-PRD.md).
 *
 * A guest can read their own requests (their account page lists them) and
 * nothing else; nobody but the team can change one.
 */

const ownOrStaff: Access = ({ req }) => {
  const { user } = req
  if (!user) return false
  if (isStaffUser(user)) return true
  if (user.collection === 'customers') return { customer: { equals: user.id } }
  return false
}

export const STAFF_REQUEST_STATUSES = [
  'new',
  'contacted',
  'confirmed',
  'declined',
  // The guest's own cancellation (10 December 2026), set by
  // POST /booking/staff-request/cancel only.
  'cancelled',
] as const

/** The statuses a guest may still cancel from: the team has not settled it yet. */
export const STAFF_REQUEST_CANCELLABLE: readonly string[] = ['new', 'contacted']
export { EVENT_TYPES, EVENT_TYPE_LABELS, eventTypeLabel } from '../lib/staff-request-event-types'

/**
 * Cancelled is the guest's own choice, from their Account page (QA T3, 10 Dec
 * 2026). A signed-in team member setting it would email the team "cancelled by
 * the guest", which would not be true. The guest's cancel route updates without
 * a user, so it passes; anyone signed in to the admin or the API is refused.
 * Keeping an already cancelled request cancelled (saving notes) is fine.
 */
export const onlyGuestCancels: CollectionBeforeChangeHook = ({ data, originalDoc, req }) => {
  if (data?.status !== 'cancelled' || !req.user) return data
  if (originalDoc?.status === 'cancelled') return data
  throw new APIError(
    'Only the guest can cancel a request, from their Account page. Set it to Declined instead.',
    400,
    undefined,
    true,
  )
}

export const StaffRequests: CollectionConfig = {
  slug: 'staff-requests',
  labels: { singular: 'Staff or wedding request', plural: 'Staff and wedding requests' },
  admin: {
    useAsTitle: 'reference',
    defaultColumns: ['reference', 'role', 'eventDate', 'guests', 'name', 'status'],
    group: 'Bookings',
    description:
      'Requests for hostesses and waiters (Event Staff) and for a wedding planner (Weddings). Call or email the guest, then set the status.',
  },
  access: { read: ownOrStaff, create: isStaff, update: isStaff, delete: isStaff },
  hooks: {
    beforeChange: [onlyGuestCancels],
    afterChange: [notifyTeamOfStaffRequest, notifyStaffRequestChange],
  },
  fields: [
    { name: 'reference', type: 'text', index: true, admin: { readOnly: true } },
    {
      name: 'role',
      label: 'Wanted',
      type: 'select',
      required: true,
      options: [
        { label: 'Hostesses', value: 'hostesses' },
        { label: 'Waiters', value: 'waiters' },
        { label: 'Hostesses and waiters', value: 'both' },
        { label: 'Wedding planner', value: 'wedding-planner' },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'hostessCount',
          label: 'Hostesses requested',
          type: 'number',
          min: 1,
          max: 5000,
          // Staff headcounts; a wedding planner request has none.
          admin: { readOnly: true, condition: (data) => data?.role !== 'wedding-planner' },
        },
        {
          name: 'waiterCount',
          label: 'Waiters requested',
          type: 'number',
          min: 1,
          max: 5000,
          // Staff headcounts; a wedding planner request has none.
          admin: { readOnly: true, condition: (data) => data?.role !== 'wedding-planner' },
        },
      ],
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'new',
      index: true,
      options: STAFF_REQUEST_STATUSES.map((value) => ({
        label: value.charAt(0).toUpperCase() + value.slice(1),
        value,
      })),
      // The team never offers Cancelled (see onlyGuestCancels); it still shows on
      // a request the guest has cancelled.
      filterOptions: ({ options, data }) =>
        (data as { status?: string } | undefined)?.status === 'cancelled'
          ? options
          : options.filter(
              (option) => (typeof option === 'string' ? option : option.value) !== 'cancelled',
            ),
      admin: { position: 'sidebar' },
    },
    {
      name: 'customer',
      label: 'Guest account',
      type: 'relationship',
      relationTo: 'customers',
      required: true,
      index: true,
      admin: { readOnly: true },
    },
    {
      type: 'row',
      fields: [
        { name: 'name', type: 'text', required: true },
        { name: 'email', type: 'email', required: true },
        { name: 'phone', type: 'text' },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'eventType',
          label: 'Type of event',
          type: 'select',
          required: true,
          options: EVENT_TYPES.map((value) => ({ label: EVENT_TYPE_LABELS[value], value })),
        },
        { name: 'guests', label: 'Guests at the event', type: 'number', required: true, min: 1 },
        {
          name: 'staffWanted',
          label: 'Staff wanted',
          type: 'number',
          min: 1,
          // Removed from the form on 10 Dec 2026 (the team asks by phone). The column
          // stays for older requests, shown only when one was given.
          admin: { readOnly: true, condition: (data) => data?.staffWanted != null },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'eventDate', label: 'Date', type: 'text', required: true, index: true },
        { name: 'startTime', label: 'Starts at', type: 'text' },
        { name: 'hours', type: 'number', min: 1, max: 24 },
      ],
    },
    // A wedding planner request only (14 December 2026).
    {
      type: 'row',
      admin: { condition: (data) => data?.role === 'wedding-planner' },
      fields: [
        { name: 'brideName', label: "Bride's name", type: 'text' },
        { name: 'groomName', label: "Groom's name", type: 'text' },
        { name: 'budget', label: 'Budget', type: 'text' },
      ],
    },
    { name: 'venue', label: 'Area or venue', type: 'text', required: true },
    { name: 'notes', type: 'textarea' },
    { name: 'locale', type: 'text', admin: { readOnly: true } },
    {
      name: 'internalNotes',
      type: 'textarea',
      access: { read: isStaffFieldLevel },
      admin: { description: 'For the team only. Never shown to the guest.' },
    },
  ],
}
