import type { Metadata } from 'next'
import { placeListings } from '../../../../../../lib/partner-place'
import { redirect } from '../../../../../../i18n/routing'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { dataLocale, isLocale } from '@vardenia/i18n'
import config from '../../../../../../payload.config'
import { currentOwner } from '../../../../../../lib/session'
import { resolvePhotograph } from '../../../../../../lib/media'
import { addDays, beirutDate } from '../../../../../../lib/beirut'
import { roomBookingsFor, roomTypesFor } from '../../../../../../lib/room-booking'
import { roomsOversold } from '../../../../../../lib/room-availability'
import {
  RoomTypesManager,
  type ManagedRoomType,
} from '../../../../../../components/rooms/RoomTypesManager'

/**
 * Where a partner manages their hotel's room types (17 November 2026).
 *
 * Read on the server with access overridden but limited to the partner's own
 * listings; written from the browser through Payload's REST API, where the
 * room types collection's access rules and guardRoomTypeWrite check the hotel
 * again, the same way closed dates work.
 */

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'partnerRooms' })
  return { title: t('title'), robots: { index: false, follow: false } }
}

export default async function PartnerRoomsPage({ params }: Props) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  setRequestLocale(locale)

  const owner = await currentOwner()
  if (!owner) notFound()

  const hotels = (await placeListings()).filter((listing) => listing.hasRooms)
  // The tab shows only for a place with rooms; typed by address for a cafe or a
  // gym it led to an empty "Add each kind of room you sell" (15 December 2026).
  if (hotels.length === 0) redirect({ href: '/partner/listing', locale })
  const payload = await getPayload({ config })
  const result =
    hotels.length === 0
      ? { docs: [] }
      : await payload.find({
          collection: 'room-types',
          depth: 1,
          limit: 200,
          pagination: false,
          overrideAccess: true,
          locale: dataLocale(locale),
          sort: 'order',
          where: { business: { in: hotels.map((hotel) => hotel.id) } },
        })

  const roomTypes: ManagedRoomType[] = result.docs.map((doc) => {
    const d = doc as unknown as Record<string, unknown>
    const business = d.business
    const photos = (Array.isArray(d.photos) ? d.photos : []).flatMap((photo) => {
      const image = resolvePhotograph(photo as never, 'thumbnail')
      const id = (photo as { id?: unknown })?.id ?? photo
      return image && (typeof id === 'number' || typeof id === 'string')
        ? [{ id: Number(id), src: image.src }]
        : []
    })
    return {
      id: Number(d.id),
      business: Number(
        typeof business === 'object' && business !== null
          ? (business as { id: unknown }).id
          : business,
      ),
      name: String(d.name ?? ''),
      kind: d.kind === 'suite' ? 'suite' : 'room',
      description: String(d.description ?? ''),
      beds: String(d.beds ?? ''),
      sizeM2: typeof d.sizeM2 === 'number' ? d.sizeM2 : null,
      rooms: Number(d.rooms ?? 1),
      sleepsAdults: Number(d.sleepsAdults ?? 2),
      sleepsChildren: Number(d.sleepsChildren ?? 0),
      views: Array.isArray(d.views) ? (d.views as string[]) : [],
      amenities: Array.isArray(d.amenities) ? (d.amenities as string[]) : [],
      photos,
      options: (Array.isArray(d.options) ? (d.options as Record<string, unknown>[]) : []).map(
        (option) => ({
          id: String(option.id ?? ''),
          breakfast: option.breakfast === true,
          cancellation: option.cancellation === 'non-refundable' ? 'non-refundable' : 'free',
          freeCancellationDays: Number(option.freeCancellationDays ?? 1),
          payment: option.payment === 'in-advance' ? 'in-advance' : 'at-property',
          price: typeof option.price === 'number' ? option.price : null,
        }),
      ),
      active: d.active !== false,
      order: Number(d.order ?? 0),
      periods: [],
      blocks: [],
    }
  })

  // The nights each room type is open, from today on.
  const today = beirutDate()
  const periods =
    roomTypes.length === 0
      ? { docs: [] }
      : await payload.find({
          collection: 'room-availability',
          depth: 0,
          limit: 1000,
          pagination: false,
          overrideAccess: true,
          sort: 'startsOn',
          where: {
            and: [
              { roomType: { in: roomTypes.map((room) => room.id) } },
              { endsOn: { greater_than_equal: today } },
            ],
          },
        })
  for (const doc of periods.docs) {
    const d = doc as unknown as Record<string, unknown>
    const roomTypeId = Number(
      typeof d.roomType === 'object' && d.roomType !== null
        ? (d.roomType as { id: unknown }).id
        : d.roomType,
    )
    roomTypes
      .find((room) => room.id === roomTypeId)
      ?.periods.push({
        id: Number(d.id),
        startsOn: String(d.startsOn ?? ''),
        endsOn: String(d.endsOn ?? ''),
        rooms: Number(d.rooms ?? 0),
      })
  }

  // Rooms the hotel blocked for bookings made elsewhere, from today on, and
  // whether Vardenia had already sold them (the rooms the hotel is over-sold by).
  const blocks =
    roomTypes.length === 0
      ? { docs: [] }
      : await payload.find({
          collection: 'room-blocks',
          depth: 0,
          limit: 1000,
          pagination: false,
          overrideAccess: true,
          sort: 'startsOn',
          where: {
            and: [
              { roomType: { in: roomTypes.map((room) => room.id) } },
              { endsOn: { greater_than_equal: today } },
            ],
          },
        })
  if (blocks.docs.length > 0) {
    const hotelIds = hotels.map((hotel) => hotel.id)
    const horizon = addDays(today, 366)
    const [inventories, booked] = await Promise.all([
      roomTypesFor(payload, hotelIds),
      roomBookingsFor(payload, hotelIds, new Date(), new Date(`${horizon}T00:00:00Z`)),
    ])
    for (const doc of blocks.docs) {
      const d = doc as unknown as Record<string, unknown>
      const roomTypeId = Number(
        typeof d.roomType === 'object' && d.roomType !== null
          ? (d.roomType as { id: unknown }).id
          : d.roomType,
      )
      const room = roomTypes.find((candidate) => candidate.id === roomTypeId)
      if (!room) continue
      const inventory = inventories.get(room.business)?.find((type) => type.id === roomTypeId)
      const startsOn = String(d.startsOn ?? '')
      const endsOn = String(d.endsOn ?? '')
      room.blocks.push({
        id: Number(d.id),
        startsOn,
        endsOn,
        rooms: Number(d.rooms ?? 0),
        note: typeof d.note === 'string' ? d.note : '',
        oversold: inventory
          ? roomsOversold(
              inventory,
              booked.get(room.business) ?? [],
              startsOn < today ? today : startsOn,
              endsOn,
            )
          : 0,
      })
    }
  }

  // Each hotel's check-in and check-out times.
  const times =
    hotels.length === 0
      ? { docs: [] }
      : await payload.find({
          collection: 'businesses',
          depth: 0,
          limit: hotels.length,
          overrideAccess: true,
          where: { id: { in: hotels.map((hotel) => hotel.id) } },
          select: { booking: true },
        })
  const timesBy = new Map(
    times.docs.map((doc) => {
      const booking = (doc as { booking?: { checkInTime?: string; checkOutTime?: string } }).booking
      return [
        Number(doc.id),
        { checkIn: booking?.checkInTime || '15:00', checkOut: booking?.checkOutTime || '11:00' },
      ] as const
    }),
  )

  return (
    <RoomTypesManager
      locale={locale}
      hotels={hotels.map((hotel) => ({
        id: hotel.id,
        name: hotel.name,
        checkIn: timesBy.get(hotel.id)?.checkIn ?? '15:00',
        checkOut: timesBy.get(hotel.id)?.checkOut ?? '11:00',
      }))}
      today={today}
      initial={roomTypes}
    />
  )
}
