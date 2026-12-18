import {
  canHaveRoomTypes,
  isRestaurantListing,
  isTerminalStatus,
  isWholePropertyStay,
  type BookingStatus,
} from '@vardenia/core'
import { cache } from 'react'
import { headers as nextHeaders } from 'next/headers'
import { getPayload, type TypedUser, type Where } from 'payload'
import config from '../payload.config'
import { BUSINESS_USER_COLLECTION, CUSTOMER_COLLECTION, ownedBusinessIds } from '../access/index'
import {
  bookingFilterWhere,
  bookingSortFor,
  DEFAULT_FILTER,
  type BookingFilter,
} from './booking-filters'
import { beirutDate } from './beirut'
import { findEvery } from './find-every'
import { kindBookingSoon, kindCanBook } from './partner-tabs'
import { brandSummaries, groupListingsByBrand, type BrandGroup } from './brands'
import { DEFAULT_LOCALE, type Locale } from '@vardenia/i18n'
import type { Booking } from '../payload-types'

/**
 * Who is signed in, as far as the public site is concerned.
 *
 * Payload issues one cookie for every auth collection - staff, business owners
 * and customers all arrive as `payload-token` - so the collection has to be
 * checked rather than the presence of a user. `payload.auth` reports which
 * collection the token was minted against, and anything other than `customers`
 * is not a customer here. A staff member browsing the public site while signed
 * into the admin is a real case, not a contrived one, and they must not be shown
 * somebody's account page because their cookie happened to validate.
 *
 * That shared cookie name has a consequence worth knowing before it surprises
 * somebody: signing in as a customer in the same browser replaces the admin
 * session. It is a nuisance for us and invisible to everyone else, which is why
 * it is a note rather than a `cookiePrefix` change - renaming the cookie signs
 * out every existing session, including the ones on the live site.
 *
 * Wrapped in `cache()` so a page and its layout do not each pay for the token
 * check. Per-request only; nothing survives to the next request.
 *
 * # A valid cookie is not always enough, and the reason is our own CSRF list
 *
 * Payload only accepts a token from a cookie after a CSRF check
 * (`auth/extractJWT.js`). With `csrf` configured - which it is, see lib/origins -
 * the request must carry either an `Origin` header on the allowlist, or a
 * `Sec-Fetch-Site` of `same-origin`, `same-site` or `none`. A request with
 * neither is refused, and refused silently: `auth` returns a null user exactly
 * as it would for an expired token, so a signed-in customer sees the signed-out
 * page with a perfectly good cookie in their browser.
 *
 * Every current browser sends `Sec-Fetch-Site` on a top-level navigation, so
 * this works. Two things to know when it appears not to:
 *
 *  - Safari only shipped Fetch Metadata in 16.4. Anyone older cannot hold a
 *    session on a server-rendered page here, and there is nothing they can do
 *    about it from their end.
 *  - Locally, the allowlist is built from NEXT_PUBLIC_SITE_URL. Serving the app
 *    on any other port makes every `fetch` from our own pages cross-origin as
 *    far as Payload is concerned, and sign-out stops working with no error.
 *    Found the hard way on port 3002; PAYLOAD_EXTRA_ORIGINS is the fix.
 */

export interface CustomerSession {
  id: number
  email: string
  name: string
  /** False until they have followed the link in the verification email. */
  verified: boolean
}

export const currentCustomer = cache(async (): Promise<CustomerSession | null> => {
  const payload = await getPayload({ config })

  /**
   * Failures are swallowed to null rather than thrown.
   *
   * An expired or malformed token is the ordinary case - a cookie from before a
   * deploy, a session left open over a weekend - and the honest answer to "who
   * is this" is "nobody". Letting it throw turns every stale cookie into a 500
   * on a page that should simply have offered a sign-in link.
   */
  const auth = await payload
    .auth({ headers: await nextHeaders() })
    .catch(() => ({ user: null }) as { user: null })

  const user = auth.user
  if (!user || user.collection !== CUSTOMER_COLLECTION) return null

  return {
    id: Number(user.id),
    email: String(user.email ?? ''),
    name: String((user as { name?: unknown }).name ?? ''),
    verified: (user as { _verified?: unknown })._verified === true,
  }
})

/**
 * The bookings belonging to the signed-in customer.
 *
 * Run with `overrideAccess: false` and the customer's own `user`, so the
 * `{ customer: { equals: user.id } }` constraint on the Bookings collection does
 * the filtering in the database. Passing the id as a `where` clause here instead
 * would work today and would be one refactor away from a page that lists
 * everybody's bookings - the constraint has to be the collection's, not this
 * file's.
 */
export async function customerBookings(limit: number | 'history' = 50) {
  const payload = await getPayload({ config })

  const auth = await payload
    .auth({ headers: await nextHeaders() })
    .catch(() => ({ user: null }) as { user: null })

  const user = auth.user
  if (!user || user.collection !== CUSTOMER_COLLECTION) return []

  // A date filter must also find visits older than the latest 50. Keep the
  // account-close check bounded and only populate the fields the cards use.
  if (limit === 'history') {
    const history = await findEvery<Booking>(payload, {
      collection: 'bookings',
      depth: 1,
      overrideAccess: false,
      user,
      sort: ['-start', '-id'],
      select: {
        business: true,
        start: true,
        end: true,
        status: true,
        partySize: true,
        reference: true,
        guestAnswer: true,
        roomType: true,
        rooms: true,
        availabilityToday: true,
        declineReason: true,
      },
      populate: {
        businesses: {
          name: true,
          slug: true,
          _status: true,
          subcategories: true,
          contact: { phone: true },
          booking: { enabled: true, cancellationNoticeHours: true },
        },
      },
    })
    if (!history.complete) throw new Error('Incomplete customer booking history')
    return history.docs
  }

  const result = await payload.find({
    collection: 'bookings',
    // Resolves the business so the page can show a name rather than an id.
    depth: 1,
    limit,
    sort: '-start',
    overrideAccess: false,
    user,
  })

  return result.docs
}

/**
 * The listings the signed-in customer has already reviewed, as id strings.
 *
 * So the account page can invite a review only where one is still possible:
 * createReview allows one per customer per listing and refuses the second
 * with "already reviewed", which is a poor answer to a link we offered.
 *
 * Read with access overridden because a customer cannot read the Reviews
 * collection's customer field; the query is pinned to their own id, from their
 * own session, and returns listing ids only.
 */
export async function customerReviewedListings(): Promise<Set<string>> {
  const payload = await getPayload({ config })

  const auth = await payload
    .auth({ headers: await nextHeaders() })
    .catch(() => ({ user: null }) as { user: null })

  const user = auth.user
  if (!user || user.collection !== CUSTOMER_COLLECTION) return new Set()

  const result = await payload.find({
    collection: 'reviews',
    where: { customer: { equals: user.id } },
    select: { business: true },
    depth: 0,
    limit: 200,
    overrideAccess: true,
  })

  return new Set(
    result.docs.map((doc) => {
      const business = (doc as { business?: unknown }).business
      return String(
        typeof business === 'object' && business ? (business as { id: unknown }).id : business,
      )
    }),
  )
}

/**
 * Bookings split into what is still ahead and what is behind.
 *
 * Split on the *end* rather than the start, so a dinner that began an hour ago
 * is still "upcoming" while you are sitting at the table. Splitting on the start
 * files a booking under Past at the exact moment it matters most.
 *
 * A separate function taking an explicit `now` for two reasons. It makes that
 * rule testable without a clock, and it keeps `Date.now()` out of a component
 * body - `react-hooks/purity` rejects an impure call during render, and it is
 * right to: a value that changes between renders belongs to the data layer.
 * That rule fires in Next's build lint and not in ours, which is how it reached
 * CI; see eslint.config.mjs.
 */
export function partitionBookings<T extends { end: string; status?: string | null }>(
  bookings: T[],
  now: number = Date.now(),
): { upcoming: (T & { ended: boolean })[]; past: (T & { ended: boolean })[] } {
  const upcoming: (T & { ended: boolean })[] = []
  const past: (T & { ended: boolean })[] = []

  for (const booking of bookings) {
    /**
     * Whether the sitting itself is over, which is a different question from
     * which list it belongs in: a booking cancelled weeks ahead is filed under
     * Past and has not ended. The cancel button reads this one, because there is
     * nothing left to call off once the table has been sat at. An unreadable
     * date counts as not ended, leaving the decision to the server.
     */
    const ends = new Date(booking.end).getTime()
    const row = { ...booking, ended: Number.isFinite(ends) && ends < now }

    /**
     * Status first, then the clock.
     *
     * This used to split on the end date alone, which put a booking marked
     * completed, cancelled or no-show under "Upcoming" whenever its date had
     * not passed yet. That is exactly what a reader saw: a card reading
     * COMPLETED, filed under Upcoming, on the same screen. Nothing is upcoming
     * once it has been settled, whatever the calendar says - and an owner can
     * legitimately mark a table done before the slot ends, or cancel one weeks
     * ahead.
     */
    if (booking.status && isTerminalStatus(booking.status as BookingStatus)) {
      past.push(row)
      continue
    }

    const end = new Date(booking.end).getTime()
    // An unparseable date is shown rather than dropped. A booking that vanishes
    // from somebody's account is worse than one filed under the wrong heading.
    if (Number.isNaN(end) || end >= now) upcoming.push(row)
    else past.push(row)
  }

  return { upcoming, past }
}

/**
 * The signed-in business owner, if there is one.
 *
 * Same shape as `currentCustomer` and separate for the same reason: Payload
 * issues one cookie name for every auth collection, so the collection has to be
 * checked rather than the presence of a user. A customer's token validates
 * perfectly well; it just does not belong to somebody who manages a listing.
 *
 * Owners cannot reach the admin panel at all - `admin.user` is bound to `users`
 * - which is why they need pages of their own rather than a role on a screen
 * that already exists.
 */
export interface OwnerSession {
  id: number
  email: string
  name: string
  /** The listings this account manages. Staff-assigned; see BusinessUsers. */
  businessIds: (string | number)[]
}

export const currentOwner = cache(async (): Promise<OwnerSession | null> => {
  const payload = await getPayload({ config })

  const auth = await payload
    .auth({ headers: await nextHeaders() })
    .catch(() => ({ user: null }) as { user: null })

  const user = auth.user
  if (!user || user.collection !== BUSINESS_USER_COLLECTION) return null

  return {
    id: Number(user.id),
    email: String(user.email ?? ''),
    name: String((user as { name?: unknown }).name ?? ''),
    businessIds: ownedBusinessIds(user),
  }
})

/**
 * The listings this account manages, by name.
 *
 * # Why the dashboard needs them
 *
 * It used to title itself with the account's email address, which tells a
 * restaurant owner what they typed to get in rather than whose reservation book
 * they are looking at. A partner should land on "Italian Stories".
 *
 * It matters most in the case the email fallback handled worst: an owner with no
 * bookings yet. The names could otherwise be lifted off the populated business
 * on a booking row, which works exactly when there is already something on the
 * page and fails when the page is empty.
 *
 * One indexed query by id, on a route that is `force-dynamic` and already makes
 * two. Wrapped in `cache()` so a component asking twice does not ask twice.
 *
 * # `published` decides whether there is anywhere to send them
 *
 * The dashboard offers a link to the listing as the public sees it, and a draft
 * has no public page - `/directory/[slug]` would 404 on a listing the owner can
 * see perfectly well from here. So the status comes back with the name and the
 * link is only offered where it leads somewhere. `!== 'draft'` rather than
 * `=== 'published'`, matching what Payload's own draft filter does, so a row
 * written before drafts were switched on does not read as unpublished.
 */
export interface OwnerListing {
  id: number
  name: string
  slug: string
  /** Whether `/directory/[slug]` exists for the public. */
  published: boolean
  /**
   * The printed code for this listing, if one has been minted.
   *
   * Read here so the dashboard can offer it as a download. It is taken from the
   * owner's own listing rather than from anything in the request, which is what
   * keeps `/qr/[code]` safe to leave open: the route only checks that a code
   * exists, and the only codes a partner is ever handed are their own.
   */
  code: string
  /** A hotel: it can have room types (17 November 2026; hotels only since Task 6). */
  hasRooms: boolean
  /** The brand this listing belongs to, if any (Task 9; every place on publish since 11 Dec 2026). */
  brandId: number | null
  /** The listing it was added from as a branch, or null for a main place. */
  branchOf: number | null
  /** A restaurant (core isRestaurantListing). */
  restaurant: boolean
  /** A guest house booked whole, for which dashboard tabs show (lib/partner-tabs). */
  guestHouse: boolean
  /** `booking.enabled`, for which dashboard tabs show (lib/partner-tabs). */
  bookingEnabled: boolean
  /** Its kind of place can take bookings at all (cafes, gyms, malls... cannot), 15 December 2026. */
  canBook: boolean
  /** Booking through Vardenia is coming for its kind (nightlife, guided tours), 15 December 2026. */
  bookingSoon: boolean
}

export const ownerListings = cache(async (): Promise<OwnerListing[]> => {
  const owner = await currentOwner()
  if (!owner || owner.businessIds.length === 0) return []

  const payload = await getPayload({ config })

  const result = await payload.find({
    collection: 'businesses',
    where: { id: { in: owner.businessIds } },
    limit: owner.businessIds.length,
    depth: 0,
    // Published or not: an owner may manage a listing staff have not published
    // yet, and it is still theirs.
    overrideAccess: true,
    select: {
      name: true,
      slug: true,
      _status: true,
      qrCode: true,
      subcategories: true,
      brand: true,
      branchOf: true,
      booking: true,
    },
  })

  /**
   * The codes, in one query rather than by populating the relationship.
   *
   * `depth: 1` here would be three or four extra documents for an account with
   * one listing and a needless round trip per listing for anyone else. Same
   * reason `ownerBookings` fetches guests separately.
   */
  const codeIds = result.docs
    .map((doc) => {
      const value = (doc as { qrCode?: unknown }).qrCode
      if (typeof value === 'number' || typeof value === 'string') return value
      return (value as { id?: number | string } | null)?.id ?? null
    })
    .filter((id): id is number | string => id !== null)

  const codes = new Map<string, string>()
  if (codeIds.length > 0) {
    const found = await payload.find({
      collection: 'qr-codes',
      where: { id: { in: codeIds } },
      limit: codeIds.length,
      depth: 0,
      overrideAccess: true,
      select: { code: true },
    })
    for (const doc of found.docs) {
      codes.set(String(doc.id), String((doc as { code?: unknown }).code ?? ''))
    }
  }

  return result.docs.map((doc) => {
    const value = (doc as { qrCode?: unknown }).qrCode
    const codeId =
      typeof value === 'number' || typeof value === 'string'
        ? value
        : ((value as { id?: number | string } | null)?.id ?? null)

    return {
      id: Number(doc.id),
      name: String(doc.name ?? ''),
      slug: String(doc.slug ?? ''),
      published: (doc as { _status?: unknown })._status !== 'draft',
      code: codeId === null ? '' : (codes.get(String(codeId)) ?? ''),
      hasRooms: canHaveRoomTypes((doc as { subcategories?: string[] | null }).subcategories ?? []),
      brandId: brandIdOf((doc as { brand?: unknown }).brand),
      branchOf: brandIdOf((doc as { branchOf?: unknown }).branchOf),
      restaurant: isRestaurantListing(
        (doc as { subcategories?: string[] | null }).subcategories ?? [],
      ),
      guestHouse: isWholePropertyStay(
        (doc as { subcategories?: string[] | null }).subcategories ?? [],
      ),
      bookingEnabled: (doc as { booking?: { enabled?: unknown } | null }).booking?.enabled === true,
      canBook: kindCanBook((doc as { subcategories?: string[] | null }).subcategories ?? []),
      bookingSoon: kindBookingSoon(
        (doc as { subcategories?: string[] | null }).subcategories ?? [],
      ),
    }
  })
})

const brandIdOf = (value: unknown): number | null => {
  const id =
    typeof value === 'number' || typeof value === 'string'
      ? value
      : (value as { id?: number | string } | null)?.id
  const n = Number(id)
  return id !== undefined && id !== null && id !== '' && Number.isFinite(n) ? n : null
}

/**
 * This partner's listings grouped by restaurant brand, for the dashboard's
 * branches view (Task 9): each brand with its listings, then the listings
 * with no brand. Built on ownerListings, so it shows exactly what the
 * partner already sees. See lib/brands groupListingsByBrand.
 */
export const ownerBrandGroups = cache(
  async (locale: Locale = DEFAULT_LOCALE): Promise<BrandGroup<OwnerListing>[]> => {
    const listings = await ownerListings()
    if (listings.length === 0) return []
    const brandIds = listings.map((l) => l.brandId).filter((id): id is number => id !== null)
    const payload = await getPayload({ config })
    const brands = await brandSummaries(payload, brandIds, locale)
    return groupListingsByBrand(listings, brands)
  },
)

/**
 * The days this owner's listings are shut, from today onwards.
 *
 * # Why each one carries a booking count
 *
 * Entering a closure does not cancel anything. That is deliberate and it is the
 * safe direction: a venue closing a week in March must not have its confirmed
 * tables cancelled underneath it by a rule nobody pressed, with the guests
 * emailed automatically. But the silent version of that is worse - a restaurant
 * marks itself closed, believes it is dealt with, and four families arrive.
 *
 * So the count is the whole point of this function. The closure stops new
 * bookings; the number beside it says how many are already there, and what
 * happens to those is the decision of the person who promised them a table.
 *
 * Counted with one query for every closure rather than one each, and only when
 * there is a closure to count against.
 */
export interface OwnerClosure {
  id: number
  business: number
  startsOn: string
  endsOn: string
  note: string
  /** Live bookings already falling inside this period. Nothing is cancelled for them. */
  bookings: number
}

export async function ownerClosures(): Promise<OwnerClosure[]> {
  const payload = await getPayload({ config })

  const auth = await payload
    .auth({ headers: await nextHeaders() })
    .catch(() => ({ user: null }) as { user: null })

  const user = auth.user
  if (!user || user.collection !== BUSINESS_USER_COLLECTION) return []

  const today = beirutDate()

  /**
   * `overrideAccess: false` with the owner's own session, so the Closures
   * collection applies `{ business: { in: ownedBusinessIds(user) } }` in the
   * database. Nothing here decides whose closures these are.
   *
   * Only the ones that have not finished. A venue does not need last August on
   * screen, and a list that only grows is a list nobody reads.
   */
  const found = await payload.find({
    collection: 'closures',
    where: { endsOn: { greater_than_equal: today } },
    sort: 'startsOn',
    limit: 50,
    depth: 0,
    overrideAccess: false,
    user,
  })

  const closures = found.docs.map((doc) => ({
    id: Number(doc.id),
    business: Number(
      typeof doc.business === 'object' && doc.business ? doc.business.id : doc.business,
    ),
    startsOn: String(doc.startsOn ?? ''),
    endsOn: String(doc.endsOn ?? ''),
    note: String(doc.note ?? ''),
    bookings: 0,
  }))

  if (closures.length === 0) return closures

  /**
   * Every live booking from today onwards, tallied against the closures in one
   * pass. `pending` and `confirmed` only: a table already cancelled is not a
   * family who will arrive to a locked door, which is the only thing this number
   * is for.
   */
  const live = await payload.find({
    collection: 'bookings',
    where: {
      and: [
        { status: { in: ['pending', 'confirmed'] } },
        { start: { greater_than_equal: `${today}T00:00:00.000Z` } },
      ],
    },
    limit: 500,
    depth: 0,
    overrideAccess: false,
    user,
    select: { business: true, start: true },
  })

  for (const booking of live.docs) {
    const day = beirutDate(new Date(String(booking.start)))
    const businessId = Number(
      typeof booking.business === 'object' && booking.business
        ? booking.business.id
        : booking.business,
    )

    for (const closure of closures) {
      if (closure.business !== businessId) continue
      if (day >= closure.startsOn && day <= closure.endsOn) closure.bookings += 1
    }
  }

  return closures
}

/**
 * The bookings this owner may see.
 *
 * `overrideAccess: false` with the owner's own `user`, so the constraint comes
 * from the Bookings collection - `{ business: { in: ownedBusinessIds(user) } }`
 * - and is applied in the database. Writing the filter here instead would work
 * today and would be one careless refactor away from a page showing a
 * competitor's reservations.
 *
 * Sorted by start, soonest first: an owner opening this wants tonight, not last
 * March.
 *
 * # The guest's name is fetched separately, and deliberately
 *
 * `depth: 1` does not populate `customer` for an owner, because Customers is
 * `selfOrStaff` and an owner is neither. That is the right rule - a partner has
 * no business reading our customer list - but it left the dashboard showing a
 * booking with nobody's name on it, which is close to useless: "someone, two
 * people, Tuesday". Found by looking at the rendered page.
 *
 * So the name and phone are looked up here with access overridden, and *only*
 * those two fields are put on the row. Not the email, which is the key the whole
 * account system is built on and is not needed to greet somebody at a door; not
 * the record itself. Opening the collection to owners instead would have been
 * the easier change and a much larger grant - and it cannot even be expressed as
 * a Where constraint, since a customer row carries no reference to a booking.
 */
export interface OwnerBookingGuest {
  name: string
  phone: string
  /**
   * Times this guest has sat down here before, counted across this owner's own
   * listings and nowhere else. See `withGuests` for why that boundary holds.
   *
   * `null` means the count could not be made reliably, not zero. A venue with
   * more past bookings than one read can cover gets no number rather than a low
   * one - undercounting a regular is exactly the error that turns a loyal guest
   * away, so "unknown" is the only honest alternative.
   */
  visits: number | null
  /** Of the bookings behind them, the ones nobody arrived for. `null` as above. */
  missed: number | null
}

/**
 * Searching by guest name, without letting an owner read the customer list.
 *
 * The name lives on Customers, which an owner cannot see, so a name search has
 * to become a set of ids first. That lookup runs with access overridden and its
 * result is used only as a filter - the ids go into a bookings query that is
 * still constrained to this owner's own listings by the collection. So a search
 * can never surface a customer who has not booked with them.
 *
 * Returns undefined when there was nothing to look up, which the `Where` builder
 * treats differently from "looked and found nobody".
 */
async function customerIdsMatching(
  payload: Awaited<ReturnType<typeof getPayload>>,
  search: string,
): Promise<(string | number)[] | undefined> {
  if (!search) return undefined

  const found = await payload.find({
    collection: 'customers',
    where: { name: { like: search } },
    limit: 50,
    depth: 0,
    overrideAccess: true,
  })

  return found.docs.map((doc) => doc.id)
}

export interface OwnerBookingsResult {
  /**
   * `ended` says whether the sitting is over, which decides which actions the
   * dashboard may honestly offer. Stamped here rather than worked out in the
   * component, for the same reason `partitionBookings` takes an explicit `now`:
   * `react-hooks/purity` refuses a `Date.now()` during render, and it is right
   * to - a value that changes between renders belongs to the data layer. One
   * clock for the whole list, so two bookings a minute apart cannot disagree.
   */
  docs: (Booking & { guest: OwnerBookingGuest | null; ended: boolean; started: boolean })[]
  totalDocs: number
  /** Requests still waiting on an answer, across every filter. */
  awaiting: number
  /** Which page of the result this is, from 1, and how many there are. */
  page: number
  totalPages: number
}

/**
 * A where narrowed to some listings. Access control still applies on top
 * (overrideAccess false), so this can only ever narrow an owner's own rows.
 */
const inPlaces = (where: Where, places?: readonly (string | number)[]): Where =>
  places && places.length > 0 ? { and: [where, { business: { in: [...places] } }] } : where

export async function ownerBookings(
  filter: BookingFilter = DEFAULT_FILTER,
  limit = 100,
  page = 1,
  /** Only these listings (the dashboard's chosen place, lib/partner-place). */
  places?: readonly (string | number)[],
): Promise<OwnerBookingsResult> {
  const empty = { docs: [], totalDocs: 0, awaiting: 0, page: 1, totalPages: 1 }
  const payload = await getPayload({ config })

  const auth = await payload
    .auth({ headers: await nextHeaders() })
    .catch(() => ({ user: null }) as { user: null })

  const user = auth.user
  if (!user || user.collection !== BUSINESS_USER_COLLECTION) return empty

  const customerIds = await customerIdsMatching(payload, filter.search)

  const result = await payload.find({
    collection: 'bookings',
    where: inPlaces(bookingFilterWhere(filter, { customerIds }), places),
    depth: 1,
    limit,
    // A venue with more than a page of bookings could not reach the rest: the
    // count said 240 and the list stopped at 100 with no way on.
    page: Math.max(1, Math.floor(page) || 1),
    // The reader's order, or the window's own (lib/booking-filters).
    sort: bookingSortFor(filter),
    overrideAccess: false,
    user,
  })

  /**
   * Counted separately and deliberately outside the filter.
   *
   * A request waiting for an answer is the one thing on this page that is
   * costing somebody something while it sits there, and it must stay visible
   * while the reader is looking at, say, last month's no-shows. A badge that
   * disappears because of a filter is a badge that stops being trusted.
   */
  const waiting = await payload.find({
    collection: 'bookings',
    /*
     * Every unanswered request, whatever its date. It counted upcoming ones
     * only, so a request left unanswered past its evening dropped out of the
     * count and the banner and sat in "Past" for ever, the guest never told.
     * The page lists those separately so they can be closed.
     */
    where: inPlaces(
      bookingFilterWhere({ ...DEFAULT_FILTER, status: 'pending', window: 'all' }),
      places,
    ),
    limit: 0,
    depth: 0,
    overrideAccess: false,
    user,
  })

  const now = Date.now()
  const withEnded = (await withGuests(payload, result.docs, user)).map((doc) => {
    const end = new Date(doc.end).getTime()
    /**
     * An unparseable date counts as not yet ended - the safe direction. The
     * worst case is one fewer button, rather than a no-show recorded against
     * somebody who was never given the chance to arrive.
     */
    const start = new Date(doc.start).getTime()
    return {
      ...doc,
      ended: Number.isFinite(end) && end < now,
      // The bill can be entered from the start (guardBookingWrite).
      started: Number.isFinite(start) && start <= now,
    }
  })

  return {
    docs: withEnded,
    totalDocs: result.totalDocs,
    awaiting: waiting.totalDocs,
    page: result.page ?? 1,
    totalPages: result.totalPages ?? 1,
  }
}

/**
 * Puts the guest's name, phone and history on each booking, and nothing else.
 *
 * Split out of `ownerBookings` when that grew filters. `depth: 1` does not
 * populate `customer` for an owner, because Customers is `selfOrStaff` and an
 * owner is neither, so the name and phone are read here with access overridden
 * and only those two fields are copied onto the row.
 *
 * # The history is a different kind of fact, and is fetched differently
 *
 * A restaurant deciding whether to hold a table on a Saturday wants to know
 * whether this person has eaten there before, and whether they once booked and
 * never came. Both are the venue's own record of its own guest.
 *
 * What it must never become is a report on where else somebody eats. So unlike
 * the name lookup, the history query runs with `overrideAccess: false` and the
 * owner's `user`, which puts the Bookings collection's own
 * `{ business: { in: ownedBusinessIds(user) } }` constraint in front of it in
 * the database. A guest who dines at four listed restaurants shows as a regular
 * at each one and reveals nothing at any of them about the other three.
 *
 * One read for the whole page rather than one per row, paged rather than capped
 * at a round number. It used to be `limit: 1000` with a comment admitting it
 * would undercount past that, which is the wrong trade for this particular
 * number: a venue looks at "been here 8 times" to decide whether to hold a
 * table, and a silent undercount turns a regular away.
 *
 * So it pages, and when it genuinely cannot finish - fifty thousand past
 * bookings among the hundred guests on one screen - the counts come back `null`
 * and the dashboard prints nothing rather than something low. A missing line is
 * read as "we do not know"; a wrong number is read as fact.
 *
 * The fix on that day is still the grouped count in SQL that the old comment
 * named. This just stops being wrong in the meantime.
 */
async function withGuests<T extends { customer?: unknown }>(
  payload: Awaited<ReturnType<typeof getPayload>>,
  docs: T[],
  user: TypedUser,
): Promise<(T & { guest: OwnerBookingGuest | null })[]> {
  const customerIds = [
    ...new Set(
      docs
        .map((doc) => {
          const value = (doc as { customer?: unknown }).customer
          if (typeof value === 'number' || typeof value === 'string') return value
          return (value as { id?: number | string } | null)?.id ?? null
        })
        .filter((id): id is number | string => id !== null),
    ),
  ]

  const guests = new Map<string, OwnerBookingGuest>()

  if (customerIds.length > 0) {
    const [found, history] = await Promise.all([
      payload.find({
        collection: 'customers',
        where: { id: { in: customerIds } },
        limit: customerIds.length,
        depth: 0,
        overrideAccess: true,
      }),
      findEvery<{ customer?: unknown; status?: string }>(payload, {
        collection: 'bookings',
        where: {
          customer: { in: customerIds },
          /**
           * Only what actually happened. `pending` and `cancelled` are dropped:
           * a request nobody answered and a table somebody called off are not
           * visits, and counting them would let anyone inflate their own
           * standing at a restaurant by booking and cancelling.
           */
          status: { in: ['confirmed', 'completed', 'no-show'] },
          // Behind them, not ahead. A booking for next Friday is not a visit yet.
          end: { less_than: new Date().toISOString() },
        },
        depth: 0,
        // The whole boundary. See the note above this function.
        overrideAccess: false,
        user,
        select: { customer: true, status: true },
      }),
    ])

    const visits = new Map<string, number>()
    const missed = new Map<string, number>()

    for (const row of history.docs) {
      const value = (row as { customer?: unknown }).customer
      const id =
        typeof value === 'number' || typeof value === 'string'
          ? value
          : ((value as { id?: number | string } | null)?.id ?? null)
      if (id === null) continue

      const key = String(id)
      const tally = row.status === 'no-show' ? missed : visits
      tally.set(key, (tally.get(key) ?? 0) + 1)
    }

    for (const doc of found.docs) {
      const key = String(doc.id)
      guests.set(key, {
        name: String((doc as { name?: unknown }).name ?? ''),
        phone: String((doc as { phone?: unknown }).phone ?? ''),
        /**
         * `null`, not a partial count, when the read could not finish. A number
         * that is merely low reads as fact and is acted on; the dashboard
         * prints nothing for null. See the note above this function.
         */
        visits: history.complete ? (visits.get(key) ?? 0) : null,
        missed: history.complete ? (missed.get(key) ?? 0) : null,
      })
    }
  }

  return docs.map((doc) => {
    const value = doc.customer
    const id =
      typeof value === 'number' || typeof value === 'string'
        ? value
        : ((value as { id?: number | string } | null)?.id ?? null)

    return { ...doc, guest: id === null ? null : (guests.get(String(id)) ?? null) }
  })
}
