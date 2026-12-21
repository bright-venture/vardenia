# Nightlife booking: design

Date: 17 December 2026. Status: draft, awaiting the owner's approval.

## Intent

Nightlife listings (bars, lounges, clubs) become bookable. A guest reserves a
table for a night; the venue confirms or declines. It works like restaurant
booking, plus what a night out needs: the event on that night, the kind of
table, a package with a price, optional extras, and the venue's house rules.

Why: the owner's list of 14 December 2026 says "Nightlife will book (its flow
is decided later)". A customer mock-up (four steps: Your Night, Your Table,
Packages, Details and Review) shows the options wanted. Its visual design is
NOT to be copied; only the options are.

## Goals

- A guest can request a table at a nightlife venue for a date and time, choose
  a table type, a package and extras, and see the total before sending.
- Each venue sets up its own event nights, table types, packages, extras and
  house rules from the partner dashboard (and staff can from the admin).
- The venue confirms or declines, exactly as a restaurant does.
- The package total is the booking's estimated amount, so the monthly bill
  has a figure without waiting for anyone to type one.

## Non-goals

- No online payment, no deposit. Everything is paid at the venue ("Due today
  $0" in the mock-up). A deposit may come later and is out of this design.
- No capacity counting (same as restaurants: the venue decides).
- No ticketing, guest lists or door entry.
- Stamp, passport and points are not touched.
- Other services (activities, tours, transport) are not touched. Generic
  parts (the package price on a booking) are written generically, but only
  nightlife uses them.
- The magazine places form and its own regions are not touched.

## Anti-goals

- Nightlife must not require a new booking pipeline. If it needs its own
  separate confirm/decline, QR scan, attendance or billing path, the design
  failed.
- A venue that sets up nothing (no packages, no table types, no event nights)
  must still be bookable: "table only, menu pricing".
- Changing a package price later must never change an existing booking.

## How it works today (what is reused)

- Restaurants: the guest sends a request, the owner confirms or declines, no
  capacity check (core `restaurant-booking.ts`, `seating.ts`, database trigger
  returns early for restaurants). A guest may choose a seating area as a
  preference. The booking holds two hours or until the session closes
  (`durationMode`).
- Bookings (`collections/Bookings.ts`) already have `areaId`/`area`, `partySize`,
  `notes`, a `price` group with `total`, `currency` and `lines`, `status`, and
  the after-visit fields (QR scan, `attendanceVerdict`, `guestAmount`, `amount`).
- Billing reads the venue's amount, else the guest's estimate (`guestAmount`).
- Listings already carry `eventNights` (`fields/visit.ts`): name, weekly day or
  one date.
- Nightlife is on the "booking coming soon" list
  (`BOOKING_COMING_SOON_KINDS` in core `taxonomy.ts`). Taking it off that list
  is the switch that opens booking.
- Opening sessions (opening hours) already decide which start times are valid
  for a restaurant.

## Approaches considered

1. **Reuse the restaurant booking and add nightlife options on top (chosen).**
   Same booking collection, same confirm/decline, same after-visit and billing.
   New: venue-defined event types, table types, packages, extras, house rules,
   and a booking that remembers the choice and its price. Least new code, one
   pipeline to keep correct.
2. A separate nightlife booking collection and flow. Clean isolation, but
   duplicates confirm/decline, reminders, QR, attendance, billing and the
   partner views. Rejected: two pipelines to keep in step, against "generic
   logic applies to all services".
3. Packages only, no table types or event nights (smallest). Rejected: the
   owner wants the event on the night and the table choice, as in the mock-up.

The owner confirmed: each venue sets its own packages and prices; event nights
are not only "Live DJ".

## Design

### Event nights (extend the existing `eventNights`)

Each night: name (venue's own words, e.g. "Friday Oriental Night"), type, and
schedule (weekly day, or one date; a start time is added), plus a "bookings
closed" switch.

Type is one pick from a fixed list: Live DJ, Live band, One-man show,
Karaoke, Ladies night, Themed party, Oriental or Arabic night, Comedy or
stand-up, Dinner show, Open mic, Other. The fixed list exists for a badge and
later filtering; the name stays free text. Type labels are translated in all
10 locales.

In the guest form: when the chosen date matches an event night, show its name
and type. No match: no banner, booking still works as a normal night. A night
marked "bookings closed" refuses requests for that date with a clear message.

### Table types

Venue-named table types (e.g. "Lounge seating", "Bar seating"): name, short
note, minimum and maximum seats. A smoking choice stays a separate guest
preference as it is for restaurants. Table types are the nightlife form of the
existing seating areas: the booking keeps `areaId`/`area` so existing views
keep working. A party size outside the type's seat range is refused.
(Builder to decide whether to extend the seating-area row or add a sibling; the
rule is that the booking stores the same `areaId`/`area` fields either way.)

### Packages and extras (new, per venue)

Package: name, short description, price (USD), unit (per table or per guest),
optional min and max guests, optional drinks/service text, which nights it
applies to (every night, or chosen event nights), on/off.

"Table only, menu pricing" always exists, has no price and is not set up by the
venue.

Extra: name, price (USD), unit (per table, per guest, each), on/off. The guest
picks one or none.

Price of a package = price x (1 for a table, party size for a guest).
Extra likewise (each = 1).

### What a booking remembers

On the booking, in the existing `price` group: `lines` (package line, extra
line, each with label and amount), `total`, `currency`, `quotedAt`. Prices are
copied at the time of the request; later changes to the venue's packages do not
alter it. The booking also stores the event night's name and type at that time,
for the venue's view. The server recomputes the total from the venue's current
data on submit; a total sent by the browser is never trusted.

The package total is written to `guestAmount` so billing has an estimate. The
venue can still enter the real amount; billing is unchanged ("venue amount,
else guest's estimate"). Table only: no estimate (the guest or venue enters it,
as today).

### House rules (per venue, set once)

Minimum age, dress code, how long the table is held after the booking time
(hold minutes), cancellation notice (already exists for services). The guest
must tick that they have read them. These are shown in the form and in the
confirmation.

### Guest form (four steps, as in the mock-up; look is the site's own)

1. Your night: date, arrival time (from opening sessions), guests, event banner.
2. Your table: table type, smoking preference.
3. Packages and extras, with a running total.
4. Details and review: name, mobile, optional email, booking updates by
   WhatsApp or email, optional special occasion, special requests, house rules
   tick, send. The summary shows "Venue confirmation required" and "Due at the
   venue".

The builder should check how much of step 4 the restaurant form already has
(name, phone, notes) and reuse it. Special occasion is new, and is stored on
the booking and shown to the venue.

### Venue setup and view

- Partner dashboard: a Nightlife tab (for nightlife listings) to edit event
  nights, table types, packages, extras, house rules. Edits go through the
  existing partner-edit guard (`PARTNER_EDITABLE_BOOKING_KEYS` style), with
  prices and counts validated.
- The venue sees, on each request: date, time, guests, event, table type,
  package and extras with prices, total, occasion, notes.
- Staff can edit all of it from the admin.

### Switching it on

Remove `nightlife` from `BOOKING_COMING_SOON_KINDS` once built and tested. Until
then the "booking coming soon" note stays. Behind the existing booking
toggles, so a venue can turn booking off.

### Billing and after-visit

Unchanged. Nightlife is generic over the same bookings: QR scan completes,
`guestAmount`/`amount` feed the statement. The only new thing is that
`guestAmount` is pre-filled from the package total.

## Constraints

- Database changes are new migrations only (never edit old ones). The user
  migrates staging by hand. Nothing goes to production from here.
- Dev and staging share one database; no writes by the assistant.
- All guest-visible text in 10 locales (`packages/i18n`).
- Dates and times in Beirut time; nothing is clock-dependent in pure core
  logic (pass `now`).
- Type check, vitest and prettier clean on touched files.
- Do not commit; the user commits.

## What is left to the builder

- Whether table types extend the seating-area rows or sit beside them.
- The exact shape of the partner Nightlife tab and field validation limits
  (counts, name lengths, price ceilings).
- Whether packages/extras live as arrays on the listing (consistent with
  `eventNights`) or as their own collection. Preference: arrays on the
  listing, since they belong to one venue and change rarely.
- The test plan: pure core functions for price and eligibility (package valid
  for date and party size, closed night, seat range), then the request route.

## Open for later (not this work)

- Deposit or online payment.
- Filtering listings by event type.
- Guest lists, tickets.
