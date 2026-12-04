# Restaurant Booking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn restaurant booking into owner-decided requests (no capacity, no table counts) with owner-controlled hours, notice period and duration tag, plus the guest, dashboard and admin changes around it. Restaurants only.

**Architecture:** One new pure core module (`packages/core/src/restaurant-booking.ts`) holds every restaurant rule (session lookup, end time, notice rule). The web app routes restaurants through it in the booking service and in `guardBookingWrite`, while hotels and guest houses keep their current paths untouched. Owner access is widened with a nested allow-list so an owner can switch booking on or off but never touch `autoConfirm` or `capacity`. One hand-written migration carries all schema changes and is never applied by us.

**Tech Stack:** TypeScript, Payload CMS 3, Next.js (a newer version than usual: read `node_modules/next/dist/docs/` before touching routing or caching), Postgres, vitest (`pnpm --filter @vardenia/core exec vitest run <file>`, `pnpm --filter @vardenia/web exec vitest run <file>`), next-intl.

**Spec:** `/home/boush/Desktop/vardenia-restaurants-prd.pdf` (Final v5, 4 Dec 2026; read with `pdftotext`). Requirement ids N1-N3, F1, D1, D2, B1-B10 below refer to it.

## Global Constraints

- **Do not commit anything.** No `git commit`, no `git add`. Every change stays in the working tree on `staging`; the lead commits. (4 Dec 2026, direct instruction.)
- Nothing touches production: no prod DB, no `.env.prod`, no merge to main. The migration file is written and tested but never applied by us; the lead applies it (shared dev DB first).
- **Restaurants only.** Every behaviour change is gated by `isRestaurantListing(subcategories)`. Hotels, guest houses and every other kind must behave exactly as before; each task has a test proving that.
- After the visit, receipts, reviews after a visit, billing and statements are unchanged. The only exception: `durationMode: 'open'` bookings ask "Did you go?" at closing time (Task 8).
- Per-guest limits stay: 5 waiting requests, 15 upcoming bookings (`MAX_PENDING_PER_CUSTOMER`, `MAX_UPCOMING_PER_CUSTOMER` in `lib/booking-service.ts`).
- `autoConfirm` stays and only staff can change it. Owners cannot read or write it.
- Booking on/off: both owner and admin can switch it. Turning it off stops new requests only; requests already made stay answerable.
- Notice period: counted back from the booking's start, even when the owner accepted late; the listing's current value always applies; nothing is stored per booking. Empty or 0 means no notice period (today's behaviour). Pending requests can be cancelled any time.
- Duration tag values: `'2h'` (end = start + 2 hours) and `'open'` (end = closing time of the opening session the start falls in, past midnight if it closes after midnight).
- Filter names on the site: "Book online" and "Walk-in only". Walk-in = booking switched off on the listing.
- New text goes in every locale the way earlier tasks did it; non-English copy needs native review (mention in the final report).
- Never remove map or location code; never edit tokens or Tailwind config. The one allowed CSS change is the white "Request booking" label (Task 14), requested by the lead.
- The dev/test database is shared: use the existing integration pattern, create nothing permanent, clean up what you create.

## Review Focus

- **Split shifts:** a restaurant with 12:00-15:00 and 19:00-23:00 on one day: 13:00 and 20:00 book, 16:30 is refused; a session closing at 02:00 books at 00:30 on the next calendar day. (Task 2, 3)
- **Volume:** 1,000 requests for the same hour are all accepted; the same guest's 6th waiting request is still refused. (Task 4)
- **Privilege:** an owner PATCH containing `booking.autoConfirm`, `booking.capacity` or any other staff key is refused with 400; `booking.enabled` is accepted; a hotel owner sending `booking.cancellationNoticeHours` is refused. (Task 1)
- **Boundary:** with notice 2 h, a guest cancel of an accepted 19:00 booking at 16:59 works and at 17:01 is refused; pending cancels at 18:59; notice empty or 0 behaves as today; an owner can always cancel. (Task 7)
- **Old data:** restaurants with seating rows that still hold `tables` numbers, and bookings with an end time stored the old way, load and display without errors. (Task 4)

---

### Task 1: Settings and owner access (D2, B3, B10, auto-confirm stays admin-only)

**Files:**

- Create: `packages/core/src/restaurant-booking.ts` (only `isRestaurantListing` in this task)
- Modify: `packages/core/src/partner-fields.ts`, `packages/core/src/partner-fields.test.ts`, `packages/core/src/index.ts`
- Modify: `apps/web/src/fields/bookingRules.ts` (two new fields, field-level access)
- Modify: `apps/web/src/hooks/guardPartnerListingWrite.ts`, `apps/web/src/lib/field-shape.ts` (nested allow-list)
- Test: `packages/core/src/restaurant-booking.test.ts`, `apps/web/src/hooks/guardPartnerListingWrite.booking.test.ts`

**Interfaces:**

- Produces: `isRestaurantListing(subcategories: readonly (string | null | undefined)[]): boolean` (true when `canHaveSeatingAreas` is true).
- Produces: `PARTNER_EDITABLE_BOOKING_KEYS = ['enabled', 'cancellationNoticeHours', 'durationMode'] as const`.
- Produces: listing fields `booking.cancellationNoticeHours: number | null` (whole hours, 0-72) and `booking.durationMode: '2h' | 'open' | null`.

- [ ] **Step 1: Write failing tests.** In `restaurant-booking.test.ts`: `isRestaurantListing(['restaurants'])` is true, `['hotels']`, `['getaways']`, `['restaurants','getaways']` are false. In `guardPartnerListingWrite.booking.test.ts` (follow the existing guard tests' setup): owner update with `{ booking: { enabled: false } }` passes; `{ booking: { autoConfirm: true } }` and `{ booking: { capacity: 99 } }` each throw `APIError` 400 naming the key; staff updates pass untouched; a non-restaurant owner sending `{ booking: { durationMode: 'open' } }` throws 400.
- [ ] **Step 2: Run both files; expect FAIL** (function and keys not defined).
- [ ] **Step 3: Implement.** Add `isRestaurantListing`. In `partner-fields.ts` move `'booking'` from `STAFF_ONLY_LISTING_FIELDS` to `PARTNER_EDITABLE_FIELDS`, export `PARTNER_EDITABLE_BOOKING_KEYS`, and update `partner-fields.test.ts` so the "never grows into the staff side" test treats `booking` as allowed only through the nested list. Extend `checkAllowedBody` (or wrap it in the guard) so inside `booking` only `PARTNER_EDITABLE_BOOKING_KEYS` are accepted; the two new keys are accepted only when the listing is a restaurant (the guard already loads the saved listing for media; load it once). Add the two fields to `bookingRules.ts` with admin conditions (restaurants) and `access.update` open to staff and owner; set `access.update: isStaffFieldLevel` explicitly on `autoConfirm`, `capacity` and the other existing booking keys.
- [ ] **Step 4: Run both files plus `partner-fields.test.ts`; expect PASS.**
- [ ] **Step 5:** Leave uncommitted. Run `pnpm --filter @vardenia/web typecheck`; expect no errors.

### Task 2: Opening hours with several rows per day (B1)

**Files:**

- Modify: `apps/web/src/lib/hours.ts`, `apps/web/src/components/OpeningHoursTable.tsx`
- Modify: `apps/web/src/hooks/guardKindFields.ts` (or the field `validate` in `collections/Businesses.ts:735`) only if it forbids duplicate days
- Test: `apps/web/src/lib/hours.test.ts` (extend)

**Interfaces:**

- Produces: `sessionsOn(hours: OpeningHour[] | null | undefined, day: DayKey): { opens: number; closes: number }[]` (minutes since midnight, `closes` may be less than `opens` for past-midnight, skips `closed` rows, sorted by `opens`).
- Changes: `isOpenNow(hours, now)` considers every row of a day (it currently uses `hours.find` and sees only the first row).

- [ ] **Step 1: Write failing tests** in `hours.test.ts`: rows `mon 12:00-15:00` and `mon 19:00-23:00`: `isOpenNow` is true at Monday 13:00 and 20:00 Beirut time, false at 16:30 and 15:00; a `sun 20:00-02:00` row makes Monday 01:00 open; a `closed` row yields no sessions; `sessionsOn` returns two sorted sessions.
- [ ] **Step 2: Run `pnpm --filter @vardenia/web exec vitest run src/lib/hours.test.ts`; expect FAIL** on the 20:00 and 16:30 cases.
- [ ] **Step 3: Implement** `sessionsOn` and rewrite `isOpenNow` on top of it (today's rows and yesterday's past-midnight rows). Make `OpeningHoursTable` list every row of a day on one line ("12:00-15:00, 19:00-23:00"). If any validation forbids two rows for one day, relax it.
- [ ] **Step 4: Run the hours and `OpeningHoursTable` tests; expect PASS.**

### Task 3: Restaurant booking rules in core (B3, B4, B5)

**Files:**

- Modify: `packages/core/src/restaurant-booking.ts`, `packages/core/src/booking-request.ts` (make `end` optional)
- Test: `packages/core/src/restaurant-booking.test.ts`

**Interfaces:**

- Consumes: `sessionsOn` shape from Task 2 (core cannot import web; take sessions as an argument).
- Produces: `type DurationMode = '2h' | 'open'`.
- Produces: `restaurantInterval(args: { start: Date; sessions: { opens: Date; closes: Date }[]; mode: DurationMode | null | undefined }): { start: Date; end: Date } | null` (null when `start` is not inside a session; `'2h'` or null mode gives start + 2 h; `'open'` gives `closes`).
- Produces: `bookingRequestSchema` accepts a missing `end` (web service decides it).

- [ ] **Step 1: Write failing tests:** start 20:00 in a 19:00-23:00 session: `'2h'` gives 22:00, `'open'` gives 23:00, null mode gives 22:00; start 16:30 between sessions gives null; a session 19:00-02:00 with start 00:30 next day gives `'open'` end 02:00; schema parses a request without `end`.
- [ ] **Step 2: Run `pnpm --filter @vardenia/core exec vitest run src/restaurant-booking.test.ts`; expect FAIL.**
- [ ] **Step 3: Implement** both pieces (pure functions, no clock).
- [ ] **Step 4: Run it plus `booking-request.test.ts`; expect PASS.**

### Task 4: No capacity, owner decides (B4, B5, B6)

**Files:**

- Create: `apps/web/src/lib/restaurant-booking.ts`, `apps/web/src/migrations/20261205_100000_restaurant_booking.ts`, `apps/web/src/migrations-sql/restaurant-capacity-skip.test.ts`
- Modify: `apps/web/src/lib/booking-service.ts` (restaurant branch of `createBooking`, around lines 546-596), `apps/web/src/hooks/guardBookingWrite.ts` (restaurant branch, around lines 526-690), `apps/web/src/components/BookingForm.tsx` (remove the duration select for restaurants), `apps/web/src/lib/booking-form.ts`, `packages/core/src/seating.ts` (`tables` optional), `apps/web/src/fields/seatingAreas.ts`, `apps/web/src/components/partner/ListingDetailsForm.tsx` (hide the tables input), `apps/web/src/hooks/protectSeatingAreaBookings.ts`, `apps/web/src/migrations/index.ts`
- Test: `apps/web/src/lib/restaurant-booking.test.ts`, extend `booking-service.test.ts`, `packages/core/src/seating.test.ts`

**Interfaces:**

- Consumes: `restaurantInterval`, `isRestaurantListing`, `sessionsOn`.
- Produces: `checkRestaurantRequest(args: { rules; hours; closures; areas; area; now; start: Date; partySize: number; mode: DurationMode | null }): Availability` in `lib/restaurant-booking.ts`. It applies booking enabled, usable interval, not in the past, lead time, max advance days, min/max party size, closures, opening sessions, and area required when the listing has areas. It never returns `at-capacity`.
- Produces: migration `up`/`down` that replaces `"payload".enforce_booking_capacity()` with a copy of `migrations-sql/seating-capacity-trigger.sql` plus an early `RETURN NEW` for a business whose `businesses_subcategories` holds `'restaurants'` (and not `'getaways'`), and adds `businesses.booking_cancellation_notice_hours` (integer), `businesses.booking_duration_mode` (enum `'2h','open'`), `bookings.duration_mode` (same enum), `bookings.availability_today` (varchar). `IF NOT EXISTS` everywhere, like `20261204_100000_photos_later.ts`. `down` restores the previous function body.

- [ ] **Step 1: Write failing tests.** `restaurant-booking.test.ts`: 1,000 calls for the same hour all return `{ ok: true }`; 16:30 between sessions returns `closed`; a closure date returns `closed-period`; area missing on a listing with areas returns `area-required`. `booking-service.test.ts`: a restaurant request with no `end` creates a booking whose `end` equals `restaurantInterval(...).end`; a client-sent `end` is ignored; status is `pending` when `autoConfirm` is off; hotel and guest-house tests in the same file stay green unchanged; with `booking.enabled` false, a new request is refused (`bookings-disabled`) but an owner can still confirm or decline an already-pending booking (guard test); `BookingForm` for a restaurant sends only `start` (no `end`, no duration select). `seating.test.ts`: `seatingAreasProblem` accepts rows with no `tables`. `restaurant-capacity-skip.test.ts` (pattern of `seating-capacity-trigger.test.ts`): the migration SQL string contains the restaurant early-return and every non-restaurant path of the old function.
- [ ] **Step 2: Run those files; expect FAIL.**
- [ ] **Step 3: Implement.** Route the restaurant branch of `createBooking` and of `guardBookingWrite` through `checkRestaurantRequest` and `restaurantInterval` (end computed on the server, stored as before); delete only the restaurant use of `checkSeatingRequest` and `overlappingBookings`, keeping both for other kinds. Keep the `tables` column; stop requiring, validating and showing it for restaurants; `protectSeatingAreaBookings` no longer refuses removal or shrink. Keep the pending-limit logic untouched. Write the migration by hand and register it in `migrations/index.ts`. Do not run it.
- [ ] **Step 4: Run the affected files plus `booking-service.*.test.ts`, `guardBookingWrite*.test.ts`, `Businesses.seating.test.ts`; expect PASS.** Run `pnpm --filter @vardenia/web typecheck`.
- [ ] **Step 5:** Tell the lead the migration exists and has not been applied.

### Task 5: Decline with a message and today's availability (B7)

**Files:**

- Modify: `apps/web/src/collections/Bookings.ts` (`declineReason` max 500, new `availabilityToday` text max 300 with the same `isStaffOrOwnerFieldLevel` update access), `apps/web/src/components/BookingActions.tsx`, `apps/web/src/lib/booking-email.ts` (`bookingOutcomeContent`, `sendBookingOutcome`), `apps/web/src/hooks/notifyBookingStatus.ts`
- Test: extend `booking-email.test.ts`, add `apps/web/src/components/BookingActions.decline.test.tsx`

**Interfaces:**

- Produces: `sendBookingOutcome({... reason?: string, availability?: string })`; the decline email prints the reason and, under it, "What the restaurant can offer today: {availability}" when present, in the guest's locale.
- Consumes: `data.availabilityToday` written by `BookingActions` next to `declineReason`.

- [ ] **Step 1: Write failing tests:** the declined email contains both texts when both are given, only the reason when only that is given, and the existing default sentence when neither is given; `BookingActions` shows two fields on Decline and sends both in the PATCH body; a customer PATCH setting `availabilityToday` is refused by field access.
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement** the fields, the second textarea (label and hint strings in every locale), and the email block. Show both texts on the guest's booking in My bookings (`account/page.tsx` already prints `declineReason`).
- [ ] **Step 4: Run; expect PASS.**

### Task 6: Owner dashboard controls (D1, D2, B1, B3, B10, B9)

**Files:**

- Modify: `apps/web/src/components/partner/ListingDetailsForm.tsx`, `apps/web/src/lib/partner-listing-details.ts`, `apps/web/src/components/PartnerTabs.tsx`, `apps/web/src/app/(frontend)/[locale]/partner/(dashboard)/layout.tsx`
- Create: `apps/web/src/components/partner/OpeningHoursEditor.tsx`, `apps/web/src/components/partner/BookingSettings.tsx`
- Test: `PartnerTabs.test.tsx` (extend), `OpeningHoursEditor.test.tsx`, `BookingSettings.test.tsx`

**Interfaces:**

- Produces: `OpeningHoursEditor({ value: OpeningHour[]; onChange(next: OpeningHour[]): void; dir })` with add-row and remove-row per day (several rows per day, 24-hour times validated like the admin field).
- Produces: `BookingSettings({ enabled; noticeHours; durationMode; onChange })`: a switch, a notice-period hours input (0-72, empty allowed), and a "2 hours / open" choice. It never shows or sends `autoConfirm`.
- Changes: `PartnerTabs` receives no `bookings` or `statements` label when none of the owner's listings is a restaurant with booking on **and** every listing is a restaurant; otherwise as today (hotels and guest houses unchanged). Statements hidden for those owners even if old statements exist.

- [ ] **Step 1: Write failing tests:** tabs omit Bookings and Statements for an owner whose only listing is a restaurant with booking off, show them when it is on, and for a hotel owner with booking off show them as today; editor adds and removes rows and emits the array; settings emits exactly the three allowed keys.
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement** and mount `BookingSettings` and `OpeningHoursEditor` in `ListingDetailsForm` for restaurants (`kinds.seating` is the existing restaurant flag). Saves go through the existing Payload update, so the Task 1 guard applies. Turning booking on with no opening hours shows an inline error.
- [ ] **Step 4: Run; expect PASS.**

### Task 7: Cancellation notice period (B10)

**Files:**

- Modify: `packages/core/src/restaurant-booking.ts`, `packages/core/src/booking.ts` (`availableActions` gets an optional rule), `apps/web/src/hooks/guardBookingWrite.ts` (customer cancel block around line 348), `apps/web/src/components/CancelBookingButton.tsx`, `apps/web/src/app/(frontend)/[locale]/account/page.tsx`, `apps/web/src/lib/booking-email.ts` (confirmation text), `apps/web/src/app/(frontend)/[locale]/directory/[slug]/page.tsx`, `apps/web/src/components/BookingForm.tsx` (one line stating the rule)
- Test: `packages/core/src/restaurant-booking.test.ts`, `apps/web/src/hooks/guardBookingWrite.cancel-notice.test.ts`, extend `booking.test.ts`

**Interfaces:**

- Produces: `customerMayCancel(args: { status: BookingStatus; start: Date; end: Date; noticeHours: number | null | undefined; now: Date }): boolean`. Pending: true until `end`. Confirmed: true only when `now < start - noticeHours` (notice null or 0: true until `end`, as today). Any other status: false.
- Consumes: the listing's `booking.cancellationNoticeHours`, read live by the guard and the account page.

- [ ] **Step 1: Write failing tests:** the five boundary cases from Review Focus (16:59 allowed, 17:01 refused, 18:59 pending allowed, notice 0 and null as before, accepted at 18:00 for 19:00 with notice 2 cannot cancel); the guard throws 403 with a message naming the notice for a customer cancel inside it, and never for owner or staff actors; a hotel booking is never limited.
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement** the function and call it in the guard's customer-cancel branch (restaurants only); `CancelBookingButton` and the account page hide the button using the same function; the listing page, the form and the confirmation email print "Free cancellation until {time}; after that, please call the restaurant" built from the setting.
- [ ] **Step 4: Run; expect PASS.**

### Task 8: Duration tag on the booking, and "Did you go?" at closing for open bookings (B3)

**Files:**

- Modify: `apps/web/src/collections/Bookings.ts` (`durationMode` select, set by the service only), `apps/web/src/lib/booking-service.ts`, `packages/core/src/attendance.ts` (`shouldAskGuest`), `apps/web/src/lib/attendance.ts` (job query window near line 106)
- Test: `packages/core/src/attendance.test.ts` (extend), extend `booking-service.test.ts`

**Interfaces:**

- Consumes: the restaurant's `booking.durationMode` at booking time.
- Produces: `AttendanceFacts.durationMode?: 'open' | '2h' | null`; `shouldAskGuest` waits `ASK_AFTER_HOURS` for everything except `'open'`, which waits 0 (asked once `end <= now`).

- [ ] **Step 1: Write failing tests:** an `'open'` booking is asked at its end; a `'2h'` or null booking still waits 2 hours; an old booking without the field behaves as before; the service stores `durationMode` for restaurants only.
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement.** In `lib/attendance.ts` change the query cut-off so open bookings are selected, and let `shouldAskGuest` decide.
- [ ] **Step 4: Run `attendance*.test.ts`; expect PASS.**

### Task 9: Closed dates shown on the restaurant page (B2)

**Files:**

- Create: `apps/web/src/components/ClosedDatesNotice.tsx`, `apps/web/src/lib/upcoming-closures.ts`
- Modify: `apps/web/src/app/(frontend)/[locale]/directory/[slug]/page.tsx`
- Test: `apps/web/src/lib/upcoming-closures.test.ts`, `ClosedDatesNotice.test.tsx`

**Interfaces:**

- Produces: `upcomingClosures(payload: Payload, businessId: number, today: string): Promise<{ startsOn: string; endsOn: string }[]>` (ends on or after today, sorted, at most 20).
- Produces: `ClosedDatesNotice({ periods, locale })`, rendered next to the booking panel for restaurants with booking on, nothing when empty.

- [ ] **Step 1: Write failing tests:** past closures are dropped; sorting; the notice renders a range as "12-14 Aug" in the locale and renders nothing for an empty list.
- [ ] **Step 2: Run; expect FAIL.** **Step 3: Implement** (read with `overrideAccess: true`, like `closedPeriods`). **Step 4: Run; expect PASS.**

### Task 10: Two filters under Eat & Drink (F1)

**Files:**

- Modify: `apps/web/src/lib/listings.ts` (lines 78, 175, 197, 428-458, 542), `apps/web/src/components/ListingFilters.tsx`, the section page that renders it for `eat-and-drink`, `packages/i18n` message files
- Test: `apps/web/src/components/ListingFilters.test.ts` (extend), `apps/web/src/lib/listings.test.ts`

**Interfaces:**

- Changes: `FilterState.bookable?: boolean` becomes `bookable?: 'book' | 'walk-in'` (parse `?bookable=book` and `?bookable=walk-in`; legacy `?bookable=1` maps to `'book'`). `findListings` filters `booking.enabled` equals true for `'book'`, and not equals true (so null counts) for `'walk-in'`.

- [ ] **Step 1: Write failing tests:** `filterHref` round-trips both values; the query for `'walk-in'` matches a listing with no booking group; the Restaurants chip row shows "Book online" and "Walk-in only" and the other sections show neither; the legacy parameter still works.
- [ ] **Step 2: Run; expect FAIL.** **Step 3: Implement** (strings in every locale). **Step 4: Run; expect PASS.**

### Task 11: Menu upload from the dashboard, and why the guest side did not show it (B9)

**Files:**

- Modify: `apps/web/src/components/partner/ListingDetailsForm.tsx`, `apps/web/src/lib/partner-listing-details.ts`, `apps/web/src/lib/partner-media.ts` (only if the menu needs allowing), `apps/web/src/app/(frontend)/[locale]/directory/[slug]/page.tsx` (menu block near lines 245-255 and 764)
- Test: `apps/web/src/lib/partner-listing-details.test.ts` (extend), a new page-level test for the menu link

**Interfaces:**

- Consumes: the partner image upload pattern already used for `heroImage` in the same form; `menu` is already on `PARTNER_EDITABLE_FIELDS`.

- [ ] **Step 1: Reproduce first.** Attach a PDF as `menu` in the admin on a staging restaurant, load the guest page, and record exactly why the link is missing (depth of the fetch, unpublished media, or file type). Write the finding into the failing test's description.
- [ ] **Step 2: Write the failing tests:** a listing with a `menu` media renders the "View menu" link with that file's URL for a PDF and for an image; the details form submits `menu` as a media id; a replaced menu is accepted by `assertOwnMedia`.
- [ ] **Step 3: Run; expect FAIL.** **Step 4: Implement** the upload control (PDF or photo, replace and remove) and the guest-side fix found in Step 1. **Step 5: Run; expect PASS.**

### Task 12: Review form only when allowed, and errors reach Sentry (N3, B8)

**Files:**

- Modify: `apps/web/src/app/(frontend)/[locale]/directory/[slug]/page.tsx` (ReviewForm at line 846), `apps/web/src/components/ReviewForm.tsx`, `apps/web/src/lib/review-service.ts` (catch at line 177), `apps/web/src/app/reviews/route.ts`, `apps/web/src/lib/booking-service.ts` (`translateInsertError` unexpected path)
- Test: `apps/web/src/lib/review-service.test.ts` (extend), `apps/web/src/components/ReviewForm.test.tsx`

**Interfaces:**

- Consumes: `reviewEligibility(facts)` from `lib/review-eligibility.ts`; the signed-in customer's completed bookings at this listing.
- Changes: `ReviewOutcome` error variant carries `cause?: unknown`; the route calls `reportError(cause, { source: 'review.request', ... })` with the real error instead of `new Error('review create failed')`.

- [ ] **Step 1: Write failing tests:** a failing `payload.create` reaches `reportError` with the original error object; `ReviewForm` maps `not-eligible`, `already-reviewed` and `not-bookable` to readable lines (never "something went wrong"); the listing page renders no review form for a guest without a completed booking and renders it for one with.
- [ ] **Step 2: Run; expect FAIL.** **Step 3: Implement,** including `Sentry.captureException` for unexpected client-side failures in `ReviewForm` and `BookingForm` (use the existing `instrumentation-client` Sentry setup; strip personal data with `lib/redact`). **Step 4: Run; expect PASS.**
- [ ] **Step 5:** On staging, force one failed review and one failed booking; confirm both appear in Sentry with a stack (use the connected Sentry tools, read-only).

### Task 13: Live updates on the next load (N1)

**Files:**

- Create: `apps/web/src/hooks/revalidateClosures.ts`
- Modify: `apps/web/src/collections/Closures.ts`, `apps/web/src/hooks/revalidateListings.ts`, `apps/web/src/components/partner/ListingDetailsForm.tsx`, `apps/web/src/components/ClosedDates.tsx`
- Test: `apps/web/src/hooks/revalidateClosures.test.ts`, extend `revalidateListings` tests

**Interfaces:**

- Produces: `revalidateClosures: CollectionAfterChangeHook` and an after-delete twin that call the same listing-page revalidation as `revalidateListings` for the closure's business.
- Changes: after a successful save, `ListingDetailsForm` and `ClosedDates` call `router.refresh()` so the owner's own pages show the new value at once.

- [ ] **Step 1: Write failing tests:** a closure create, update and delete each trigger the listing page revalidation for that business; saving booking settings, hours, tag, areas or menu triggers it (assert on the existing hook); the details form calls refresh after a 200.
- [ ] **Step 2: Run; expect FAIL.** **Step 3: Implement.** Audit every owner-editable field named in the PRD (description, hours, closures, tag, areas, menu, booking switch, notice) and list in the final report any that still waits on a cache; do not add real-time push.
- [ ] **Step 4: Run; expect PASS.**

### Task 14: "Request booking" label is white (N2)

**Files:**

- Modify: the CSS rule that overrides the button text colour (find it first), possibly `apps/web/src/components/formStyles.ts`
- Test: add a source-level test beside `apps/web/src/lib/contrast.test.ts` if it can read the rule; otherwise a documented browser check

- [ ] **Step 1: Find the cause.** In the running app inspect the computed `color` of the submit button in `BookingForm` (`PRIMARY_BUTTON` asks for `text-surface-base`); list which stylesheet rule wins (`app/inner-pages.css`, `redesign.css`, `desktop-pages.css`, `all-screens.css` all style `.vd-booking-panel`).
- [ ] **Step 2: Fix** with the narrowest selector so only this button's label is `#fff` in normal, hover, focus and disabled states. This is the one CSS edit the lead asked for.
- [ ] **Step 3: Verify** with the `run` skill at 375 px and desktop, in English and `/ar`: label white and legible; other buttons unchanged. Record what was checked.

### Task 15: Final verification and report

- [ ] **Step 1:** `pnpm --filter @vardenia/core test`, `pnpm --filter @vardenia/web test` (the one known failure is `ContentPage.test.tsx`, a next/font load), `pnpm typecheck`, `pnpm lint`; expect only that known failure.
- [ ] **Step 2:** Run the hotel and guest-house booking tests again by name and confirm no snapshot or expectation changed.
- [ ] **Step 3:** Write `.superpowers/sdd/2026-12-04-restaurant-booking/FINAL-REPORT.md` (git-ignored scratch): what changed per PRD id, the migration to apply (shared dev first), strings needing native review, anything not browser-verified, anything still waiting on a cache. Nothing is committed.
