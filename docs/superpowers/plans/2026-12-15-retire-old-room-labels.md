# Retire the old "simple room labels" (booking.roomTypes)

> Plan only (15 December 2026). Nothing in this document has been done. It follows the
> expand/contract rule: remove the code's use first, deploy, snapshot, only then drop.

## What it is

`businesses.booking.roomTypes` is an array of `{ label, price, note }` on a listing's booking
rules, stored in the table `businesses_booking_room_types`. It was the first way a hotel
listed room kinds: names only, with no photos, rooms or availability. Since 18 November 2026
the real `room-types` collection (the Rooms tab) replaced it.

## Where it stands today (verified in the code, 15 December 2026)

- The field is `hidden: true` and `staffOnly` (`fields/bookingRules.ts`). Partners cannot
  edit it (`partner-fields.test.ts` asserts that).
- The booking form never offers the labels: `bookingFormModel` returns `roomTypes: []` for
  every listing (`lib/booking-form.ts`), pinned by `booking-form.test.ts`.
- So nothing writes it any more. The remaining readers are dead paths:
  - `lib/booking-service.ts` ~l.692: builds `roomTypeLabels` from `rules.roomTypes` to
    validate a `request.roomType` the form never sends.
  - `components/BookingForm.tsx` ~l.559-570: the `<select>` over `model.roomTypes`, which is
    always empty, so it never renders.
  - `lib/availability.ts` and `lib/booking-form.ts`: the type declarations.
- Dev database: 0 rows in `businesses_booking_room_types`, 0 bookings with a label
  (the dev data is nearly empty, so this proves nothing about production).

## What stays

`bookings.room_type` (the text label a guest chose, on a booking) **stays**. It is history:
older bookings carry it and the booking views show it. Dropping it would erase what past
guests asked for. Only the listing-level list of labels goes.

## Before anything: a read-only check on production (you run it)

```sql
select count(*) as listings_with_labels, coalesce(sum(n), 0) as label_rows
from (
  select _parent_id, count(*) as n
  from payload.businesses_booking_room_types
  group by _parent_id
) t;

select count(*) as bookings_with_a_label
from payload.bookings where room_type is not null;
```

- `label_rows = 0`: nothing to preserve, go straight to the steps below.
- `label_rows > 0`: look at which listings. If they also have real room types, the labels are
  redundant and can go. If a listing has labels and no room types, create its room types
  first (the Rooms tab), then continue.

## Steps

### Task 1: stop using it (code only, no schema change)

- `lib/booking-service.ts`: remove `roomTypeLabels` and the `request.roomType` label check.
  Keep the booking's `roomType` text for the case the code still passes one from a room line
  (`made.roomType`, ~l.398); do not change what that writes.
- `components/BookingForm.tsx` and `lib/booking-form.ts`: remove the always-empty
  `roomTypes` option list and its `<select>`. Update `booking-form.test.ts` ("offers none of
  the old room labels") to assert the model no longer has the key.
- `lib/availability.ts`: remove `roomTypes` from the rules type.
- Run the booking tests (`booking-service.*`, `booking-form`, `availability`).
- Ship this to staging, then to production, and leave it there for a release.

### Task 2: remove the field (code, still no schema change)

- `fields/bookingRules.ts`: delete the `roomTypes` array field.
- `partner-fields.test.ts`: drop `'roomTypes'` from the staff-only list (it no longer exists).
- Regenerate `payload-types.ts`.
- With the field gone, Payload stops reading and joining the table, which also trims every
  full listing read (the table was scanned 2,700+ times in the dev statistics).

### Task 3: the migration (only after Tasks 1 and 2 are live in production)

- New migration `drop_old_room_labels`, never an edit to an old one.
- First step inside it: abort with a clear message if `businesses_booking_room_types` has
  rows for a listing that has no active `room_types` row. Migrations run in one transaction,
  so an abort changes nothing and the deploy fails before the new code goes live.
- Then `DROP TABLE IF EXISTS "payload"."businesses_booking_room_types"`.
- `down`: recreate the table empty (the data is not restorable from a migration; take a
  snapshot of the table before production runs it).
- Test in `migrations-sql/` like the others: registered, guarded, idempotent.

## Risk

Low. The feature is already off, hidden and unreachable by partners, and the form has
ignored it for four weeks. The only way to lose something is an unused label list on
production, which the check above shows beforehand. Nothing here changes what a hotel
guest sees or books.

## Out of scope

`bookings.room_type` (history, kept), the `room-types` collection, and anything about
stay seasons, packages or seating areas.
