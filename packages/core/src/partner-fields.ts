/**
 * Which fields of a listing its owner may change from the partner dashboard.
 *
 * Partners edit through Payload's ordinary update on `businesses`. Access lets a
 * business-user reach only the listings attached to their account; the guard
 * hook (apps/web hooks/guardPartnerListingWrite) then refuses any key in the
 * body that is not on this list, at the top level and inside groups and arrays.
 * An edit goes live at once on the published listing, so everything here must
 * be something the owner may say about themselves in public.
 *
 * One list, appended to by later tasks. Never add a name from
 * STAFF_ONLY_LISTING_FIELDS: the test beside this file fails if you do.
 *
 * `booking` is the one group a partner may reach only in part: inside it, only
 * PARTNER_EDITABLE_BOOKING_KEYS are accepted (restaurant booking, 4 December
 * 2026). Auto-confirm, capacity and every other booking rule stay staff-only.
 */
export const PARTNER_EDITABLE_FIELDS = Object.freeze([
  'name',
  'tagline',
  'description',
  'heroImage',
  'gallery',
  'logo',
  'menu',
  'amenities',
  'payments',
  'openingHours',
  'address',
  'mapUrl',
  // The Google place picked in the search box; the server fills the point,
  // region and city from it (hooks/fillLocationFromPlace).
  'googlePlaceId',
  'location',
  // The website's region and town (core website-location): filled from the
  // Google place, chosen or typed when Google gives none. The magazine's
  // governorate and city stay the team's.
  'region',
  'town',
  'townAr',
  'contact',
  'facilities',
  'popularFacilities',
  'propertyHighlights',
  'stay',
  'features',
  'seatingAreas',
  // Nightlife booking setup (17 December 2026): table types, packages,
  // extras, house rules. Nightlife listings only (hooks/guardKindFields).
  'nightlife',
  'booking',
  // The $ to $$$$ band was here from 9 to 15 December 2026; guests never see
  // it, so partners no longer set it (the team still can, in admin).
  // What a visitor pays and free entry (15 December 2026), for the kinds
  // core guestPricesFor and canBeFreeEntry name.
  'guestPrices',
  'freeEntry',
  // Festival dates, tour and activity details, seasons (15 December 2026),
  // for the kinds core visitFieldsFor names.
  'visit',
] as const)

export type PartnerEditableField = (typeof PARTNER_EDITABLE_FIELDS)[number]

/**
 * The keys inside `booking` an owner may change (restaurant booking, 4
 * December 2026): switching booking on or off, the cancellation notice and how
 * long a table is held. The guard refuses every other booking key, naming it.
 *
 * Which owner may send which (Task 12b): the cancellation notice belongs to
 * a restaurant, a hotel or a guest house (core isServiceListing); switching
 * on and the table duration to a restaurant only
 * (RESTAURANT_ONLY_BOOKING_KEYS, core isRestaurantListing). The owner of any
 * other kind of place is refused `booking` outright, as before.
 *
 * `leadTimeMinutes` (how long before the start a guest may still ask) is
 * open to the owner of all three services, like the cancellation notice.
 *
 * Never add `autoConfirm` or `capacity`: whether a booking is confirmed on its
 * own, and how many may overlap, stay with the team. Nor `enabled`: whether a
 * place takes bookings at all is the admin's call (7 December 2026).
 */
export const PARTNER_EDITABLE_BOOKING_KEYS = Object.freeze([
  'cancellationNoticeHours',
  'durationMode',
  // 22 December 2026: how long before closing the last booking may start.
  'lastBookingMinutes',
  'leadTimeMinutes',
  // 9 December 2026: the group sizes a restaurant takes and how far ahead any
  // of the three services opens its calendar. Ranges are checked in
  // hooks/guardPartnerListingWrite. Capacity and durations stay the team's.
  'minPartySize',
  'maxPartySize',
  'maxAdvanceDays',
  // 10 December 2026: a hotel's or guest house's check-in and check-out
  // times (STAY_ONLY_BOOKING_KEYS); format checked in the partner guard.
  'checkInTime',
  'checkOutTime',
  // 10 December 2026: a guest house's longest stay, in whole days of
  // minutes, set next to its minimum nights; range checked in the guard.
  'maxDurationMinutes',
] as const)

export type PartnerEditableBookingKey = (typeof PARTNER_EDITABLE_BOOKING_KEYS)[number]

/** The booking keys only a hotel's or guest house's owner may send (10 December 2026). */
export const STAY_ONLY_BOOKING_KEYS = Object.freeze([
  'checkInTime',
  'checkOutTime',
  'maxDurationMinutes',
] as const)

/** The booking keys only a restaurant's owner may send (Task 12b). */
export const RESTAURANT_ONLY_BOOKING_KEYS = Object.freeze([
  'durationMode',
  'lastBookingMinutes',
  'minPartySize',
  'maxPartySize',
] as const)

/**
 * Listing fields the team keeps, whatever a partner sends.
 *
 * Not used to decide anything at run time (the allow-list does that, so a
 * field nobody thought of is refused by default). It exists so the test can
 * prove the allow-list never grows into the team's side: status, the
 * commercial and contract fields, the magazine fields, the classification and
 * the location the directory filters by, the submission, and Payload's own
 * bookkeeping columns.
 */
export const STAFF_ONLY_LISTING_FIELDS = Object.freeze([
  '_status',
  'tier',
  'verified',
  'slug',
  'qrCode',
  'contractStartsAt',
  'contractEndsAt',
  'commission',
  'salesOwner',
  'internalNotes',
  'issue',
  'listingNumber',
  'pageLayout',
  'isSample',
  'submission',
  'importBatch',
  'category',
  'subcategories',
  'governorate',
  'city',
  // Made from the town on save (hooks/fillWebsiteLocation), never sent.
  'townSlug',
  'brand',
  'branchOf',
  'paidWith',
  'state',
  'seo',
  'id',
  'createdAt',
  'updatedAt',
  'deletedAt',
] as const)
