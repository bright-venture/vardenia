import { embedMapSrc } from '../lib/maps-link'

/**
 * The listing on a map, as Google's own embed.
 *
 * Free: an embed is an iframe, not Google's billed map script, so there is no
 * key, no per-view charge and no JavaScript of ours. It loads lazily, so the
 * page is not slowed by a map nobody scrolls to. Shown only for a listing with
 * a point; a name-only search is not a place to pin (see lib/maps-link).
 */
export function ListingMap({
  coordinates,
  name,
}: {
  /** Payload's order: [longitude, latitude]. */
  coordinates: [number, number]
  name: string
}) {
  return (
    <div className="border-ink-100 mt-8 overflow-hidden rounded-md border">
      <iframe
        title={name}
        src={embedMapSrc(coordinates)}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        className="block h-72 w-full border-0 sm:h-96"
        allowFullScreen
      />
    </div>
  )
}
