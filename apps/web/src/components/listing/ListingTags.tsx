import type { LucideIcon } from 'lucide-react'
import {
  Accessibility,
  AirVent,
  BadgeCheck,
  Compass,
  Car,
  Leaf,
  Mountain,
  Music,
  PawPrint,
  Sparkles,
  SquareParking,
  Store,
  Trees,
  Users,
  Utensils,
  Waves,
  Wifi,
  Wine,
} from 'lucide-react'

/**
 * The tags at the top of a listing (designer, 1 Dec 2026): the kind of place,
 * the cuisine and the amenities, each with a small icon in front, the way the
 * dating and travel apps show a profile's interests.
 */
const AMENITY_ICONS: Record<string, LucideIcon> = {
  'sea-view': Waves,
  'mountain-view': Mountain,
  pool: Waves,
  spa: Sparkles,
  'valet-parking': Car,
  'free-parking': SquareParking,
  accessible: Accessibility,
  'family-friendly': Users,
  'pet-friendly': PawPrint,
  'outdoor-seating': Trees,
  'live-music': Music,
  alcohol: Wine,
  halal: BadgeCheck,
  vegetarian: Leaf,
  wifi: Wifi,
  'air-conditioning': AirVent,
}

export interface ListingTag {
  label: string
  /** `type`, `cuisine` and `activity` have their own icon; anything else is an amenity slug. */
  kind: 'type' | 'cuisine' | 'activity' | string
}

export function ListingTags({ tags }: { tags: ListingTag[] }) {
  if (tags.length === 0) return null
  return (
    <ul className="vd-listing-tags mt-5 flex flex-wrap gap-2">
      {tags.map((tag) => {
        const Icon =
          tag.kind === 'type'
            ? Store
            : tag.kind === 'activity'
              ? Compass
              : tag.kind === 'cuisine'
                ? Utensils
                : (AMENITY_ICONS[tag.kind] ?? BadgeCheck)
        return (
          <li
            key={`${tag.kind}-${tag.label}`}
            className="border-ink-100 text-ink-700 bg-surface-raised inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs"
          >
            <Icon aria-hidden className="text-ink-500 size-3.5 shrink-0" strokeWidth={1.75} />
            {tag.label}
          </li>
        )
      })}
    </ul>
  )
}
