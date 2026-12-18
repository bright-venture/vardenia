# Nightlife Booking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nightlife listings take table bookings: event night, table type, venue-priced package and extras, house rules; the venue confirms or declines like a restaurant.

**Architecture:** Reuse the restaurant request path (no capacity, owner decides, server-set end) in a sibling `createNightlifeBooking`. New pure logic in `packages/core/src/nightlife.ts` (quote, eligibility), new listing fields (`nightlife` group, extended `eventNights`), new booking fields, the price stored in the existing `price` group and copied to `guestAmount`. Opened last by taking `nightlife` off `BOOKING_COMING_SOON_KINDS`.

**Tech Stack:** Payload 3.90 (Postgres, schema `payload`), Next 16, Zod, vitest, next-intl (10 locales).

**Spec:** `docs/superpowers/specs/2026-12-17-nightlife-booking-design.md`

## Global Constraints

- Do NOT commit. At the end of each task, only suggest a commit name. (Owner rule; overrides the usual commit step.)
- Nothing to production. No writes to the shared Supabase database by the assistant: migrations are only _created_ (new files, never edit old ones); the owner runs `pnpm migrate:staging`.
- **No other service is touched (owner rule, 17 Dec 2026).** Restaurants, hotels, guest houses, tours, activities, festivals, transport, the magazine, stamp, passport and points behave exactly as before. How this is enforced:
  - Every new code path is gated by `isNightlifeListing(subcategories)`; the restaurant, hotel and guest house branches are not edited, only a new nightlife branch is added beside them (Task 5 adds a branch, never rewrites one).
  - Shared files get additive changes only: new optional keys, new fields, new functions. No existing function signature, default, message or field is changed.
  - The trigger migration (Task 3) changes only the nightlife case; the restaurant, hotel and generic cases keep their exact current text.
  - New columns are nullable/defaulted, so no existing row or other service changes.
  - `eventNights` is shared with the visit group: its new `type`, `startTime`, `closed` are optional and only shown for nightlife listings; festivals and tours keep their current form.
  - Task 11 removes only `'nightlife'` from `BOOKING_COMING_SOON_KINDS`; guided tours, car rental and airport transfers stay "coming soon".
  - **Regression gate (every task that edits a shared file):** run the existing restaurant, hotel, guest house, partner, listing and taxonomy tests before and after; the same tests must pass with no edits to them except where Task 11 changes a nightlife expectation. Any edit to an existing test for another service is a stop-and-ask.
  - Final step: `git diff --stat` reviewed against the file lists in this plan; any file outside them is explained or reverted.
- **Ask before anything shared (owner rule, 17 Dec 2026).** If something must be merged or changed for all services (a shared rule, table, default, function behaviour), stop and tell the owner first. Known shared touch points, all additive and nightlife-gated, are disclosed to the owner: request schema keys, bookings columns, the capacity trigger (show the exact SQL before it goes in the migration), `eventNights` columns, `PARTNER_EDITABLE_FIELDS`, message keys. Anything beyond this list needs the owner's go-ahead.
- Stamp, passport, points and the magazine places form and its regions are not touched.
- No business-logic change outside nightlife. Billing is unchanged: venue amount, else `guestAmount`.
- The server recomputes the price; a price or total from the browser is never read (Zod drops unknown keys).
- Money: USD, rounded to cents once per unit price, per line, total = sum of lines (`roundMoney`, core `stay.ts`).
- Dates and times are Beirut time; pure core functions take `now`/dates as arguments, never read the clock.
- All guest-visible and partner-visible text in all 10 locales (`packages/i18n/src/messages/*.json`).
- Type check: `npx tsc --noEmit -p .` in `apps/web`. Run vitest from `apps/web`. Run prettier on touched files. `src/lib/palette.test.ts` already fails; ignore it.
- A `th` in a light table footer is invisible (site CSS paints it white); use `td`.

## Review Focus

- A venue with no packages, table types or event nights is still bookable ("table only"); no estimate, `guestAmount` empty.
- A package or extra turned off, or not valid for the chosen date/party, after the form loaded: refused with a clear message, never priced as table only.
- A date with no event night books as a normal night; a night marked "bookings closed" refuses only that date.
- Weekly event night "every Friday" is matched by the Beirut calendar date of the booking start, including a start after midnight (01:00 Saturday belongs to Friday's night: see Task 1 rule).
- Price edits after booking do not change stored bookings; a total sent by the client is ignored.
- Party size outside a table type's seats, or outside a package's min/max guests, is refused.
- The database capacity trigger must not refuse a nightlife booking.

---

### Task 1: Core nightlife logic

**Files:**

- Create: `packages/core/src/nightlife.ts`, `packages/core/src/nightlife.test.ts`
- Modify: `packages/core/src/index.ts` (export all)

**Interfaces:**

- Produces (exact names, used by every later task):

```ts
export const EVENT_TYPES = [
  'live-dj',
  'live-band',
  'one-man-show',
  'karaoke',
  'ladies-night',
  'themed-party',
  'oriental-night',
  'comedy',
  'dinner-show',
  'open-mic',
  'other',
] as const
export type EventType = (typeof EVENT_TYPES)[number]
export const NIGHTLIFE_PRICE_UNITS = ['per-table', 'per-guest'] as const // packages
export const NIGHTLIFE_EXTRA_UNITS = ['per-table', 'per-guest', 'each'] as const
export const MAX_NIGHTLIFE_PACKAGES = 20,
  MAX_NIGHTLIFE_EXTRAS = 20,
  MAX_TABLE_TYPES = 10,
  MAX_EVENT_NIGHTS = 30
export interface EventNight {
  id?: string | null
  name: string
  type?: EventType | null
  day?: string | null /* 'monday'..'sunday' as in fields/visit DAYS */
  date?: string | null /* YYYY-MM-DD */
  startTime?: string | null /* HH:MM */
  closed?: boolean | null
}
export interface NightlifePackage {
  id: string
  name: string
  description?: string | null
  drinks?: string | null
  price: number
  unit: 'per-table' | 'per-guest'
  minGuests?: number | null
  maxGuests?: number | null
  nights?: string[] /* event night ids; empty/absent = every night */
  active?: boolean | null
}
export interface NightlifeExtra {
  id: string
  name: string
  price: number
  unit: 'per-table' | 'per-guest' | 'each'
  active?: boolean | null
}
export interface TableType {
  id: string
  name: string
  note?: string | null
  minSeats?: number | null
  maxSeats?: number | null
}
export interface HouseRules {
  minAge?: number | null
  dressCode?: string | null
  holdMinutes?: number | null
}
export interface NightlifeConfig {
  tableTypes?: TableType[]
  packages?: NightlifePackage[]
  extras?: NightlifeExtra[]
  rules?: HouseRules | null
}
export function isNightlifeListing(
  subcategories: readonly (string | null | undefined)[] | null | undefined,
): boolean
export function nightOf(start: Date): string // Beirut calendar date YYYY-MM-DD the NIGHT belongs to: a start before 06:00 Beirut belongs to the previous date
export function eventNightFor(
  nights: readonly EventNight[] | null | undefined,
  night: string,
): EventNight | null // dated match wins over weekly match; null if none
export type NightlifeRefusal =
  | 'night-closed'
  | 'table-type-unknown'
  | 'party-outside-seats'
  | 'package-unknown'
  | 'package-not-offered'
  | 'party-outside-package'
  | 'extra-unknown'
export type NightlifeQuote =
  | {
      ok: true
      total: number
      currency: 'USD'
      lines: { label: string; amount: number }[]
      packageName: string | null
      extraName: string | null
    }
  | { ok: false; reason: NightlifeRefusal }
export function quoteNightlife(args: {
  config: NightlifeConfig | null | undefined
  eventNights: readonly EventNight[] | null | undefined
  night: string
  partySize: number
  tableType?: string
  packageId?: string
  extraId?: string
}): NightlifeQuote
```

- Consumes: `roundMoney` from `stay.ts`; `formatUsd`/`plural` helpers if exported by `price-quote.ts` (else write the label with `$${amount.toFixed(2)}`).

Rules `quoteNightlife` enforces, in this order: closed event night for `night` -> `night-closed`; `tableType` given but not in `tableTypes` -> `table-type-unknown`; party outside that type's `minSeats`/`maxSeats` (null = no limit) -> `party-outside-seats`; `tableTypes` non-empty and `tableType` omitted -> `table-type-unknown`; `packageId` not found or `active` false -> `package-unknown`; package `nights` non-empty and the event night for `night` is null or its id not listed -> `package-not-offered`; party outside package `minGuests`/`maxGuests` -> `party-outside-package`; `extraId` not found or inactive -> `extra-unknown`. No package and no extra -> `ok` with `total: 0`, `lines: []` (table only). A line is `price * (per-guest ? partySize : 1)` rounded; labels like `Prosecco for Two, per table at $30.00` / `Open Bar, 4 guests x $45.00`.

- [ ] **Step 1: Write failing tests** in `nightlife.test.ts`: `nightOf` (Fri 23:30 Beirut -> Fri; Sat 01:00 Beirut -> Fri; Sat 06:00 -> Sat; use UTC instants and Beirut offset incl. summer time); `eventNightFor` (weekly Friday matches a Friday date; a dated night wins over weekly on the same date; none -> null); `quoteNightlife`: table only total 0; per-table $30 with party 2 -> 30; per-guest $45 party 4 -> 180; extra each $10 + package -> sum of rounded lines; and one test per `NightlifeRefusal` value; package scoped to event night id X offered on the night of X, refused on another date.
- [ ] **Step 2:** Run `cd apps/web && npx vitest run ../../packages/core/src/nightlife.test.ts` (or the path form the repo's core tests use; check `packages/core/package.json`). Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `nightlife.ts` per the interface; export from `index.ts`. Reuse the existing Beirut helper in core if one exists (grep `Beirut` in `packages/core/src`), else compute with `Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Beirut'})`.
- [ ] **Step 4:** Run the test file. Expected: all pass. Run `npx tsc --noEmit -p .` in `apps/web`.
- [ ] **Step 5:** Suggest commit name: `Nightlife: core rules for event nights, table types, packages and price quote`.

---

### Task 2: Listing fields and the new migration

**Files:**

- Create: `apps/web/src/fields/nightlife.ts`, `apps/web/src/migrations/20261218_100000_nightlife_booking.ts` and its `.json` snapshot (follow the pair convention of `20261215_100000_guest_prices_amenities.*`; the `.ts` has `up`/`down`).
- Modify: `apps/web/src/fields/visit.ts` (event nights: add `type` select from `EVENT_TYPES`, `startTime` text `HH:MM`, `closed` checkbox), `apps/web/src/collections/Businesses.ts` (a "Nightlife" tab with `condition: isNightlifeListing(subcategories)`, containing `nightlifeField`), `apps/web/src/migrations/index.ts` (register), the hook that restricts fields by kind (find it: `grep -rn "canHaveSeatingAreas" apps/web/src/hooks` -> `guardKindFields`): a `nightlife` value on a non-nightlife listing is refused, as for seating areas.
- Test: `apps/web/src/collections/Businesses.nightlife.test.ts`, extend `guardKindFields` test.

**Interfaces:**

- Produces: group `nightlife` on `businesses` with arrays `tableTypes` (name, note, minSeats, maxSeats), `packages` (name, description, drinks, price, unit, minGuests, maxGuests, `nights` as text array of event night ids, active default true), `extras` (name, price, unit, active default true), and group `rules` (minAge, dressCode, holdMinutes default 15). Row `id` as Payload gives (string-cast). Names `localized: true` and max lengths: name 80, description 200, drinks 500, dressCode 120. Price min 0, max 100000. Use the core `MAX_*` caps as `maxRows`.
- Consumes: `NightlifeConfig` shape from Task 1 (a loader in Task 5 maps Payload rows to it).

- [ ] **Step 1:** Write failing tests: a nightlife listing accepts a row of each array; a restaurant listing with `nightlife` data is refused by the kind guard; event night with `type: 'one-man-show'` and `closed: true` saves; price below 0 refused.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement the field, tab, event night additions, kind guard. Write the migration as new tables/columns only (`businesses_nightlife_*` tables, event night columns, plus `bookings` columns of Task 3 in this same migration), idempotent (`IF NOT EXISTS`) like neighbouring migrations, with RLS on any new table if the latest migrations enable it (see `20261216_130000_row_level_security_new_tables`); copy its approach. Do NOT run it.
- [ ] **Step 4:** Run the tests and `npx tsc --noEmit -p .`. Expected: pass. Check the generated `.json` snapshot matches what `payload migrate:create` would produce: if the CLI is usable without writing to the database, use it; otherwise hand-edit following the previous snapshot.
- [ ] **Step 5:** Suggest commit name: `Nightlife: listing fields (table types, packages, extras, house rules) and event night type`.

---

### Task 3: Booking fields and the capacity trigger

**Files:**

- Modify: `apps/web/src/collections/Bookings.ts` (fields below), the same migration `20261218_100000_nightlife_booking.ts` (columns plus trigger change), `apps/web/src/migrations-sql/seating-capacity-trigger.sql` is NOT edited: write the new function body inside the new migration, as `20261205_100000_restaurant_booking` did for restaurants (read it first).
- Test: `apps/web/src/collections/Bookings.nightlife.test.ts`.

**Interfaces:**

- Produces: on bookings a group `nightlife` (all optional, read-only after creation except for staff): `eventName`, `eventType` (select `EVENT_TYPES`), `tableTypeId`, `tableTypeName`, `smoking` checkbox, `occasion` text (max 80), `rulesAcceptedAt` date, `packageId`, `extraId`. Package and extra text live as lines in the existing `price.lines`. `areaId` is NOT used for nightlife (the area select is restaurant kinds only; ruling: new group instead of reusing it, because `area` is a fixed select).
- The trigger returns early for a booking whose business has subcategory `nightlife`, exactly as it does for restaurants.
- Field access: `nightlife.*` readable by the owner and staff; written only by the server (create via `overrideAccess`) and staff.

- [ ] **Step 1:** Failing tests: a booking with `nightlife` data is stored and read back; an owner can read it, a different owner cannot; a customer cannot write it through the REST API.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Add fields and finish the migration (columns + new trigger function body). Read `20261205_100000_restaurant_booking` and mirror how it detects restaurants in SQL.
- [ ] **Step 4:** Tests + tsc. Expected: pass. State in the report: migration not run, owner must run `pnpm migrate:staging` before the form is tried on staging.
- [ ] **Step 5:** Suggest commit name: `Nightlife: booking fields and no capacity limit for nightlife tables`.

---

### Task 4: Request schema and nightlife request check

**Files:**

- Modify: `packages/core/src/booking-request.ts` (add optional `tableType`, `extraId`, `occasion` max 80, `smoking` boolean, `rulesAccepted` boolean; `packageId` already exists), tests in `booking-request.test.ts`.
- Create: `apps/web/src/lib/nightlife-booking.ts`, `nightlife-booking.test.ts`.

**Interfaces:**

- Produces: `export function checkNightlifeRequest(args: { rules; hours; closures; config: NightlifeConfig|null; eventNights: EventNight[]|null; now: Date; start: Date; partySize: number; mode: DurationMode|null; request: Pick<BookingRequest,'tableType'|'packageId'|'extraId'|'rulesAccepted'> }): { ok: true; interval: {start:Date;end:Date}; quote: Extract<NightlifeQuote,{ok:true}>; event: EventNight|null } | { ok: false; reason: UnavailableReason | NightlifeRefusal | 'rules-not-accepted' }`
- It calls `checkRestaurantRequest` (lib/restaurant-booking) with `areas: []`, `area: undefined` for hours, closures, lead time, party limits and the interval; then `quoteNightlife` with `night = nightOf(start)`. If the listing has any house rules (`minAge`, `dressCode`) then `rulesAccepted !== true` -> `rules-not-accepted`.

- [ ] **Step 1:** Failing tests: schema accepts the new keys and drops an unknown `total`; `checkNightlifeRequest` cases: valid table-only; valid with package; each refusal reason passes through; closed event night; rules present but not accepted; no rules, not accepted is fine.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Add refusal wording: extend `unavailableMessage` (lib/availability.ts) or add `nightlifeRefusalMessage(reason, locale)` using i18n keys from Task 8 (messages server-side live where the other refusal messages are; follow `unavailableMessage`).
- [ ] **Step 4:** Tests + tsc. Expected: pass.
- [ ] **Step 5:** Suggest commit name: `Nightlife: booking request check`.

---

### Task 5: Booking service and guard

**Files:**

- Modify: `apps/web/src/lib/booking-service.ts` (new `createNightlifeBooking`, dispatch in `createBooking` before the generic path, next to the `isRestaurantListing` branch at ~line 643), `apps/web/src/hooks/guardBookingWrite.ts` (nightlife create branch, near the restaurant one around line 640: no capacity, end set by the server, same allowed-kind rule), `apps/web/src/app/booking/request/route.ts` (return `price.total` when present; `restaurant:` flag for the venue email stays true for tables), `apps/web/src/lib/booking-price.ts` (reuse `priceSnapshotData`).
- Create: `apps/web/src/lib/nightlife-config.ts`: `nightlifeConfigOf(business): NightlifeConfig` and `eventNightsOf(business): EventNight[]` (map Payload rows, localized names to English/first string like `packageLabel`).
- Test: `booking-service.nightlife.test.ts`, extend `guardBookingWrite.test.ts`.

**Interfaces:**

- Consumes: Task 1, 4. Produces: nightlife bookings written with `status: 'pending'` (guard applies `autoConfirm`), `start`/`end` from the checked interval, `nightlife` group, `price` snapshot (`total`, `currency`, `lines`, `quotedAt`; `nights` 0 or 1 per existing type, follow what `priceSnapshotData` needs), `guestAmount = quote.total` only when `quote.total > 0`, `durationMode`, replay-safe via `requestId` exactly as restaurants.
- A price snapshot is stored only when a package or extra was chosen.

- [ ] **Step 1:** Failing tests, using the existing restaurant service test harness as the model: table-only booking has no `price` and no `guestAmount`; package booking stores lines, total, `guestAmount`; a later price change leaves the stored price; client `total` ignored; refusals return `code: 'unavailable'` or `'invalid'` (package/extra/table type) per `STATUS_FOR`; retry with the same `requestId` returns the same booking; capacity not counted (two overlapping bookings both accepted); guard refuses a nightlife booking by a customer through REST create.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Do not change the restaurant path.
- [ ] **Step 4:** Tests + tsc. Expected: pass. Run `npx vitest run src/lib src/hooks` (whole booking area) to prove restaurants and hotels are unaffected.
- [ ] **Step 5:** Suggest commit name: `Nightlife: create bookings with package price and estimated amount`.

---

### Task 6: Public data for the guest form

**Files:**

- Modify: `apps/web/src/lib/listing-public.ts` (new `nightlifePublic(listing): NightlifePublic | null`), `apps/web/src/components/BookingPanel.tsx` (passes it), `apps/web/src/lib/booking-form.ts` (form model: nightlife steps).
- Test: `listing-public.nightlife.test.ts`, `booking-form.nightlife.test.ts`.

**Interfaces:**

- Produces: `NightlifePublic = { eventNights: EventNight[]; tableTypes; packages (active only); extras (active only); rules; hasOptions: boolean }`. Inactive rows, internal ids not needed by the guest, and nothing staff-only are included; null when the listing is not nightlife or booking is off.
- Form model rule: `hasOptions` false (no packages, types, extras) collapses the form to steps 1, 4 (night, details).

- [ ] **Step 1:** Failing tests for both. **Step 2:** Run, FAIL. **Step 3:** Implement. **Step 4:** Pass + tsc. **Step 5:** Suggest: `Nightlife: public listing data for the booking form`.

---

### Task 7: Guest booking form

**Files:**

- Create: `apps/web/src/components/booking/NightlifeBooking.tsx` (client component, four steps: Your night, Your table, Packages and extras, Details and review), `NightlifeBooking.test.tsx`.
- Modify: `apps/web/src/components/BookingForm.tsx` or `BookingPanel.tsx` to render it for nightlife listings (read how the restaurant branch is selected; `BookingForm.restaurant.test.tsx` is the test model).
- Use `quoteNightlife` from core for the running total (display only), `PackagePicker` patterns from `BookingExtras.tsx`, site form styles (`formStyles`). Not a copy of the mock-up's look: the site's own design (invoke the `vardenia-ux` skill when building).

**Behaviour (exact):**

- Step 1: date, arrival time (start options from the listing's opening hours as the restaurant form does), guests; event banner (name + translated type label) when `eventNightFor` matches; closed night shows an error and blocks Continue.
- Step 2: table type radio (name, note, seats range; only types whose seat range fits the party), smoking choice. Skipped when no table types.
- Step 3: package radio ("Table only, menu pricing" first, then active packages valid for the night and party; price and unit shown), optional extra select; summary shows lines and total; "Due at the venue".
- Step 4: occasion (optional), notes (existing notes + consent behaviour), house rules shown with an "I have read the venue's rules" checkbox when the venue has rules; submit sends `packageId`, `tableType`, `extraId`, `occasion`, `smoking`, `rulesAccepted`, `requestId`; handles 401/403 like the restaurant form; shows the returned reference and total.
- Never says "available"; refusals render the server's sentence.

- [ ] **Step 1:** Failing component tests: step flow and Back; closed night blocks; package filtered by party; running total equals `quoteNightlife`; submit body has no `total`; no-options listing shows two steps; rules checkbox required only when rules exist.
- [ ] **Step 2:** Run. Expected: FAIL. **Step 3:** Implement. **Step 4:** Pass + tsc + prettier. Also check the real page in the browser on localhost with a nightlife listing once Task 11 is done (note this in the report; the assistant can't see the user's dev server).
- [ ] **Step 5:** Suggest: `Nightlife: four-step guest booking form`.

---

### Task 8: Translations

**Files:**

- Modify: `packages/i18n/src/messages/{en,ar,fr,...}.json` (all 10) for form text, event type labels (`EVENT_TYPES`), refusal messages, partner tab labels.

- [ ] **Step 1:** Failing test: the repo's locale-parity test (find it: `grep -rn "messages" packages/i18n/src/*.test.ts`) passes only when all 10 files have the same keys; add the keys to `en` first and watch it fail. **Step 2:** Add keys to all 10 (Arabic written properly; other locales may follow the existing practice for new keys in recent commits, e.g. `monthSoFar*`). **Step 3:** Run parity test and tsc. **Step 4:** Suggest: `Nightlife: translations`.

---

### Task 9: Partner dashboard "Nightlife" tab

**Files:**

- Modify: `packages/core/src/partner-fields.ts` (add `'nightlife'` to `PARTNER_EDITABLE_FIELDS`), `apps/web/src/lib/partner-listing-edit.ts` (draft type, validation, save mapping, allowed-path regex at the end, id preservation, as done for `seatingAreas` and `eventNights`), `apps/web/src/hooks/guardPartnerListingWrite.ts` if it lists fields, `apps/web/src/lib/partner-tabs.ts`, the partner listing page `apps/web/src/app/(frontend)/[locale]/partner/(dashboard)/listing/page.tsx` plus its form component (find how seating areas are edited and mirror it).
- Test: `partner-listing-edit.nightlife.test.ts`, page/form tests mirroring the seating ones.

**Rules:** names required and trimmed; price number >= 0, <= 100000; unit in allowed list; min <= max for seats and guests; package `nights` ids must belong to the listing's event nights (drop unknown ids); rows over `MAX_*` refused; event night `startTime` matches `^\d{2}:\d{2}$`; `type` in `EVENT_TYPES`; owner cannot edit another listing's data; only nightlife listings show the tab.

- [ ] **Step 1:** Failing tests for validation (one per rule), id preservation on save, and the path allow-list. **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** Pass + tsc + the whole `partner` test set. **Step 5:** Suggest: `Nightlife: partner dashboard setup for tables, packages, extras and rules`.

---

### Task 10: Venue and staff view of a request

**Files:**

- Modify: the partner bookings list/detail component (find with `grep -rn "durationMode\|areaId" apps/web/src/components apps/web/src/app/*frontend* | head`), the admin Bookings view columns if they show the area, the venue notification email text in `lib/booking-email.ts` (one extra line: package/event when present).
- Test: extend the matching component tests.

**Shows:** event name and type, table type, smoking, package and extras lines with prices, total, occasion, notes. Nothing for non-nightlife bookings changes.

- [ ] **Step 1:** Failing tests: nightlife booking renders the lines; restaurant booking renders exactly as before (snapshot-free assertions). **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** Pass + tsc. **Step 5:** Suggest: `Nightlife: venue sees the package, table and event on each request`.

---

### Task 11: Open nightlife for booking

**Files:**

- Modify: `packages/core/src/taxonomy.ts` (remove `'nightlife'` from `BOOKING_COMING_SOON_KINDS`, update the comment), tests that name nightlife as coming soon (`taxonomy.test.ts`, `partner-tabs.test.ts`, `partner-fields`, listing page tests: grep `coming soon` and `nightlife`), `docs/LISTING-CATEGORIES-QA.md` (line 183 and the nightlife section), `apps/web/src/fields/bookingRules.ts` + `guardBookingWrite.ts` comments that list nightlife as never booked.

- [ ] **Step 1:** Update the failing expectations first (nightlife `canTakeBookings` true; "booking coming soon" note gone for nightlife, still shown for guided tours, car rental, airport transfers). Run: FAIL. **Step 2:** Make the change. **Step 3:** Full run: `cd apps/web && npx vitest run` plus core tests, `npx tsc --noEmit -p .`, prettier on touched files. Expected: green except `palette.test.ts`. **Step 4:** Report to the owner: run `pnpm migrate:staging` after merging branches, create a test nightlife listing with packages, book from a customer account, confirm in the partner dashboard, check statement amount. **Step 5:** Suggest: `Nightlife: open booking`.

---

## Self-review notes

- Spec coverage: event nights (T1, T2, T7), table types (T1, T2, T3, T7), packages/extras (T1, T2, T5, T7), price on booking and `guestAmount` (T5), house rules (T2, T4, T7), partner setup (T9), venue view (T10), switch-on (T11), translations (T8), billing unchanged (no task needed; T5 test asserts `guestAmount`).
- Ruling (deviation from spec text): table type is stored in a new `nightlife` group on the booking, not `areaId`/`area`, because `area` is a fixed select of restaurant area kinds. The spec left this to the builder.
- Open for the builder: exact SQL of the trigger change (read the restaurant migration), whether `nights` in the price snapshot should be 0 or 1 for a single night, the exact partner form component to mirror.
