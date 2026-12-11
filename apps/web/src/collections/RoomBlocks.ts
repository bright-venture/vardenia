import type { Access, CollectionConfig } from 'payload'
import { fixedOnceCreated, isStaffUser, ownedBusinessIds } from '../access/index'
import { guardRoomBlockWrite } from '../hooks/guardRoomBlockWrite'
import {
  revalidateRoomTypeAfterChange,
  revalidateRoomTypeAfterDelete,
} from '../hooks/revalidateRoomTypes'

/**
 * Rooms a hotel took off sale itself (10 December 2026).
 *
 * A guest who phones the hotel and takes two rooms never touches Vardenia, so
 * Vardenia would keep selling those rooms. Like lowering "rooms to sell" in
 * Booking.com's extranet, the hotel says so here: a room type, some nights and
 * a number of rooms, with an optional note ("phone booking, Mr Haddad"). The
 * blocked rooms are taken off every night they cover, on top of the guests'
 * bookings, and deleting the block gives them back. It is not a booking: no
 * guest, no email, no bill, and the open dates are left as they are.
 *
 * A block may take more rooms than are free (the sale may already have been
 * made on Vardenia): the partner page then says the hotel is over-sold.
 */

const own: Access = ({ req }) => {
  const { user } = req
  if (!user) return false
  if (isStaffUser(user)) return true
  const owned = ownedBusinessIds(user)
  return owned.length > 0 ? { business: { in: owned } } : false
}

const create: Access = ({ req }) => isStaffUser(req.user) || ownedBusinessIds(req.user).length > 0

export const RoomBlocks: CollectionConfig = {
  slug: 'room-blocks',
  labels: { singular: 'Room block', plural: 'Room blocks' },
  admin: {
    useAsTitle: 'startsOn',
    defaultColumns: ['roomType', 'startsOn', 'endsOn', 'rooms', 'note'],
    group: 'Directory',
    description:
      'Rooms the hotel took off sale for bookings made outside Vardenia (a phone call, a walk-in).',
  },
  access: { read: own, create, update: own, delete: own },
  hooks: {
    beforeValidate: [guardRoomBlockWrite],
    afterChange: [revalidateRoomTypeAfterChange],
    afterDelete: [revalidateRoomTypeAfterDelete],
  },
  indexes: [{ fields: ['roomType', 'startsOn', 'endsOn'] }],
  fields: [
    {
      name: 'roomType',
      type: 'relationship',
      relationTo: 'room-types',
      required: true,
      index: true,
      access: { update: fixedOnceCreated },
      // Opened from a listing's Rooms tab, only that listing's room types.
      filterOptions: ({ data }) =>
        data?.business
          ? {
              business: {
                equals:
                  typeof data.business === 'object' && data.business !== null
                    ? (data.business as { id: unknown }).id
                    : data.business,
              },
            }
          : true,
    },
    {
      /** Copied from the room type by the guard, so access can filter on it. */
      name: 'business',
      label: 'Listing',
      type: 'relationship',
      relationTo: 'businesses',
      index: true,
      admin: { readOnly: true },
    },
    {
      name: 'startsOn',
      label: 'First night',
      type: 'text',
      required: true,
      index: true,
      admin: { placeholder: 'YYYY-MM-DD' },
    },
    {
      name: 'endsOn',
      label: 'Last night',
      type: 'text',
      required: true,
      index: true,
      admin: {
        placeholder: 'YYYY-MM-DD',
        description: 'Inclusive. The guest leaves the next morning.',
      },
    },
    {
      name: 'rooms',
      label: 'Rooms blocked',
      type: 'number',
      required: true,
      min: 1,
      max: 1000,
    },
    {
      name: 'note',
      label: 'Note',
      type: 'text',
      maxLength: 200,
      admin: { description: 'For the hotel only, for example "phone booking, Mr Haddad".' },
    },
  ],
}
