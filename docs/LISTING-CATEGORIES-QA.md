# Listing categories QA (15 December 2026)

What to test for each kind of place after the 15 December work: dashboard tabs by kind, opening hours for every place, amenities per kind, guest prices, visit details, event nights, services, festival editions, and no branches for historic sites.

## Before you start

1. **Run the migration first.** `20261215_100000_guest_prices_amenities` must be applied to the dev/staging database (`pnpm migrate:staging`). Without it, partner sign-in says "That email and password do not match an account", and the directory and listing pages show "Something went wrong".
2. **Test accounts.** One partner per kind of place, on the dev database:
   - Email: `qa-nb-<kind>@vardenia.local`, for example `qa-nb-pools@vardenia.local`.
   - Password: `QA_NB_PARTNER_PASSWORD` in `.env.test-accounts` at the repo root (the same for all of them).
   - Sign in at `/en/partner/login`, on the Businesses tab.
3. **The listing page.** Each partner owns the test listing `qa-nb-<kind>`. Find it in the directory by its name.
4. **Sign out between kinds**, or use a private window, so you are always in the right account.

## Checks for every kind (do these once per account)

Repeat for each kind below; each section then lists what is special to that kind.

**Dashboard tabs** (every kind in this file except Restaurants):

- You see: Business profile, Listing details, Scans, Branches, Add-ons.
- You do NOT see: Bookings, Statements, Rooms.
- The browser tab title on `/en/partner` reads "Business profile - Vardenia", never "Your bookings".
- The header link reads "Partner dashboard".

**Opening hours** (Listing details, every kind except festivals):

- An Opening hours editor with Monday to Sunday.
- Hint text: the general wording, not the restaurant one about bookings.
- Save some hours, reload: they stay. On the listing page you see the timetable and, at the right time, "Open now".

**Amenities** (Listing details):

- Only the amenities listed for that kind below. Anything not listed must not be offered.
- Tick two, save, reload: they stay, and both show on the listing page.

**Closures** (Business profile): the closures text talks about the place being closed, with no booking words.

**QR text and Branches example**: neutral wording, and the branch name example uses the listing's own name (for example "<name> Jounieh").

**Arabic**: switch to `/ar`, open Listing details and the listing page, and check that everything reads right to left and nothing is clipped. Prices and times stay left to right.

---

## Cafes (`qa-nb-cafes@vardenia.local`)

- **Amenities offered (15):** Sea view, Mountain view, Valet parking, Free parking, Wheelchair accessible, Family friendly, Pet friendly, Outdoor seating, Live music, Alcohol served, Halal options, Vegetarian options, Wi-Fi, Air conditioning, Kids' play area.
- **Prices:** no Prices section. Price range ($ to $$$$) stays.
- **Visit details:** none.
- **Branches:** yes.

## Pools (`qa-nb-pools@vardenia.local`)

- **Amenities offered (17):** Sea view, Mountain view, Spa, Valet parking, Free parking, Wheelchair accessible, Family friendly, Live music, Alcohol served, Wi-Fi, Showers, Lockers, Changing rooms, Towels provided, Sunbeds, Kids' pool, Lifeguard on duty. ("Pool", "Outdoor seating", "Halal options" and "Vegetarian options" are not offered.)
- **Prices:** boxes for Entry and Child (US dollars). Enter Entry 15, leave Child blank. On the listing: a "Prices" section with "Entry: $15" and no Child line.
- **Visit details:** Season only, with "Open from" and "Open until" month lists (default "Open all year"). Set June to September. On the listing, under Visit details: "Season: June to September".
- **Branches:** yes.

## Nightlife (`qa-nb-nightlife@vardenia.local`)

- **Business profile:** booking is on (nightlife venues take table requests since 17 December 2026; the "coming soon" note is gone).
- **Amenities offered (10):** Sea view, Mountain view, Pool, Valet parking, Free parking, Wheelchair accessible, Outdoor seating, Live music, Alcohol served, Air conditioning.
- **Prices:** Entry and Minimum charge. Enter Minimum charge 50. The listing shows "Minimum charge: $50".
- **Event nights:** an "Event nights" list with "Add an event night". Each night has Name, Every (a weekday, or "One date only"), Date, Kind of night, Starts at, "Closed to bookings this night", Details. Test:
  - "Latin night", Every Friday, Details "Salsa lesson at 21:00".
  - "New Year", One date only, 31 December 2026.
  - A night with no name: saving says "Give the event night a name."
  - "One date only" with no date: saving asks you to choose a weekday or a date.
  - A date already past: it saves, but does not show on the listing.
  - On the listing, under Visit details then Event nights: "Latin night: Every Friday" with the details below, then "New Year: 31 December 2026". Weekly nights come first, in week order.
- **Tables, packages and rules** (Listing details): table types (name, note, fewest and most seats), packages (name, price in US dollars, per table or per guest, guest limits, tied to some event nights or all, offered on/off), extras, and house rules (minimum age, dress code, how long a table is held). Test:
  - A package with a negative or non-numeric price, or a table type with fewest seats above most seats: saving is refused beside the field.
  - A package tied to "Latin night": a guest booking another night does not see it.
  - A night marked "Closed to bookings this night": the guest form says the venue is not taking bookings that night and does not continue.
- **Booking as a guest:** four steps (the night, the table, package and extras, details). A venue with nothing set up has two steps and books table only. The total shown is only an estimate; it is paid at the venue. With house rules set, the guest must tick the rules box.
- **Venue's view:** the venue's email and the partner dashboard show the event, table type, smoking, package lines with prices, total and occasion.
- **One kind only:** in the admin, choosing Nightlife together with Restaurants is refused ("A nightlife venue cannot also be a restaurant").
- **Booking settings (partner):** a nightlife owner sets the cancellation notice, lead time, group sizes, days ahead and how long a table is held, like a restaurant (no menu). Booking on/off stays with the team.
- **Staff can correct** a booking's nightlife details (occasion typo) in the admin.
- **Branches:** yes.

### After the visit: reporting a problem, and package bills (every service)

- On the report page and on the scan screen the guest must pick a reason from a dropdown: "I did not come" or "The amount is different" (then they type what they paid).
- Staff decide on the booking. **Did not come:** guest right = nothing billed, venue right = the venue's amount. **Amount differs:** guest right = the amount the guest typed, venue right = the venue's amount.
- A nightlife booking with a **package** has a fixed bill: the venue's bill box is pre-filled and locked at the package price (plus any extra), staff can still correct it, and the guest is only offered "I did not come".
- Needs `pnpm migrate:staging` (new columns `problem_reason`, `problem_amount`). Reports made before it keep the old behaviour.

## Historic sites (`qa-nb-historic-sites@vardenia.local`)

- **Tabs:** Business profile, Listing details, Scans. **No Branches and no Add-ons** (new). Going to `/en/partner/branches` directly offers no place to copy from.
- **Amenities offered (9):** Sea view, Mountain view, Free parking, Wheelchair accessible, Family friendly, Pet friendly, Guided visits, Audio guide, Gift shop.
- **Prices:** Entry and Child, plus a tick box "Entry is free". Tick it: the listing shows "Free entry" under Prices.
- **Visit details:** Season. Set it, and check it shows on the listing.

## Guided tours (`qa-nb-guided-tours@vardenia.local`)

- **Business profile:** the "booking coming soon" note.
- **Amenities offered (6):** Wheelchair accessible, Family friendly, Pet friendly, Air conditioning, Pickup from your hotel, Equipment provided.
- **Prices:** Per person and Child. Enter Per person 40. The listing shows "Per person: $40".
- **Visit details:**
  - Meeting point: "Main gate of the Byblos citadel".
  - Departures: add Saturday 09:30 and Saturday 14:00, plus Monday 09:00. On the listing: "Monday: 09:00" then "Saturday: 09:30, 14:00".
  - Duration (hours) 3.5. The listing shows "3.5 hours".
  - Largest group 12. The listing shows "Up to 12 people".
  - Languages: tick English and French. The listing shows "English and French".
  - What is included: "Transport, entry tickets". It shows under Included.
  - Error cases: a departure with no time, and Largest group 0. Both are refused with a message beside the box.
- **Branches:** yes.

## Festivals (`qa-nb-festivals@vardenia.local`)

- **Listing details:** **no Opening hours editor**. Instead, the Visit details hint says a festival runs on dates.
- **Amenities offered (11):** Sea view, Mountain view, Valet parking, Free parking, Wheelchair accessible, Family friendly, Pet friendly, Live music, Alcohol served, Kids' play area, Food court.
- **Prices:** Tickets from, plus "Entry is free".
- **Festival dates:** "Add dates". Each edition has First day, Last day, a "Tickets for this edition" list ("Add a ticket": a name and a price in US dollars, up to 10), and "Line-up of this edition". Test:
  - One edition that includes today: the listing shows its dates with "On now".
  - One edition next summer with its own line-up and three tickets: VIP 120, General admission 40, Full pass 150. The listing shows them under its dates, cheapest first: "General admission: $40", "VIP: $120", "Full pass: $150", then the line-up.
  - A ticket with a name and no price, or a price and no name, is refused. A ticket row left wholly blank is ignored.
  - One edition last year: it does not show while a future one exists.
  - Delete all but the past one: the listing shows only it, under "Last edition".
  - Last day before first day: refused.
- **Line-up and Ticket link:** the listing line-up shows under Line-up, and a "Buy tickets" button opens the link in a new tab. A link without `https://` is refused.
- **No Open now:** neither the listing page nor its directory card shows hours or "Open now", and the "Open now" filter in the directory never lists it.
- **Branches:** yes.

## Activities (`qa-nb-activities@vardenia.local`)

- **Business profile:** no "booking coming soon" note (activities are listing only).
  Needs migration `20261216_100000_activity_types_offers` on the database first.

- **Amenities offered (10):** Sea view, Mountain view, Free parking, Wheelchair accessible, Family friendly, Equipment provided, Pickup from your hotel, Showers, Lockers, Changing rooms. No Pool, no Pet friendly.
- **Prices block:** none. Activities price each line of their price list instead.
- **Visit details:** Kinds of activity, Price list, Season. No Meeting point, and no Duration or Minimum age for the whole listing.
  - Kinds of activity: 29 tick boxes in 5 groups (In the air, On and under water, On land, On snow, Other). Tick Scuba diving and Snorkelling.
  - Price list: "Add a line" up to 15 lines. Each line: What, Kind of activity (only the kinds ticked above), Duration, Minimum age, Level (Beginners welcome or Experience needed), Price per person, Child price.
  - Add "Discovery dive", Scuba diving, 3 hours, age 10, Beginners welcome, $80. Add "Snorkelling trip", Snorkelling, 2 hours, $35, child $20.
  - A line with a price but no name: "Name this line, for example Discovery dive." A line with a name but no price is refused. A blank line is ignored.
- **On the listing:**
  - Tags at the top: "Scuba diving" and "Snorkelling", each with a compass icon.
  - Under Visit details, "Prices": one box per line, name and "$80 per person" on the first row, then "Scuba diving · 3 hours · Beginners welcome · Ages 10 and up". The snorkelling line ends with "Child $20".
  - Untick Snorkelling and save: the save is refused, and the snorkelling line says "This kind of activity is no longer ticked above: tick it again, or remove this line." Remove the line (or tick Snorkelling again) and the save goes through; the Snorkelling tag is gone from the listing.
  - A line with no kind set (for example a gift voucher) saves fine.
- **Branches:** yes.

## Malls (`qa-nb-malls@vardenia.local`)

- **Amenities offered (10):** Valet parking, Free parking, Wheelchair accessible, Family friendly, Pet friendly, Wi-Fi, Air conditioning, Food court, Cinema, Kids' play area.
- **Prices:** none. **Visit details:** none.
- **Branches:** yes.

## Gyms (`qa-nb-gyms@vardenia.local`)

- **Amenities offered (14):** Pool, Spa, Valet parking, Free parking, Wheelchair accessible, Wi-Fi, Air conditioning, Showers, Lockers, Changing rooms, Towels provided, Women-only hours, Group classes, Personal training.
- **Prices:** Day pass, Week pass, Month pass. Enter Day pass 10 and Month pass 60. The listing shows both, Day pass first.
- **Visit details:** none.
- **Branches:** yes.

## Services (`qa-nb-services@vardenia.local`)

Services are counters such as Whish and OMT.

- **Amenities offered (4):** Free parking, Wheelchair accessible, Wi-Fi, Air conditioning.
- **Prices:** none.
- **Visit details:** only "Service". No Languages and no Regions served.
  - Service: "Money transfer and bill payment". On the listing, under Visit details: "Service: Money transfer and bill payment".
- **Branches:** yes.

## Restaurants, booking off (`qa-nb-restaurants@vardenia.local`)

This listing has booking switched off on purpose.

- **Tabs:** Bookings, Statements, Business profile, Listing details, Scans, Branches, Add-ons (7 tabs). Bookings and Statements stay even with booking off.
- **Bookings tab:** a note saying booking through Vardenia is off and to write to the Vardenia team to turn it on. No link, and Listing details has no way to turn it on (only admin can). Listing details says the same: "Online booking is off. To start taking bookings through Vardenia, contact the Vardenia team."
- **Statements tab:** opens. It is empty if the place has none.
- **Listing details:** Opening hours with the restaurant hint, seating areas, booking settings and menu, as before.
- **Amenities offered:** the original 16 (Sea view to Air conditioning). None of the new ones.
- **Prices and Visit details:** none. Price range stays.
- **Listing page:** no "Request a table" button while booking is off.
- **Arabic:** the booking off note reads right.

## Hotels and guest houses, booking off (no test account yet)

There is no test listing for these yet. Creating one is a dev database change, so ask first. Once there is one, with booking off:

- **Tabs:** Bookings and Statements stay, plus Rooms for a place with room types. Bookings shows the booking off note.
- **Listing details:** no Opening hours editor (the team keeps hotel and guest house hours).
- **Amenities offered:** hotels the original 16. Guest houses (getaways): Sea view, Mountain view, Pool, Spa, Free parking, Wheelchair accessible, Family friendly, Pet friendly, Outdoor seating, Wi-Fi, Air conditioning, Kids' pool, Sunbeds.
- **Prices and Visit details:** none. Their own room and stay prices are unchanged.

## Directory (public, any visitor)

- The amenity filter still shows only the original 16 amenities.
- "Open now" never lists a festival.
- Each test listing shows its Prices and Visit details sections only when something is filled in. A listing with nothing filled in shows neither.

## Not covered by this test

- Booking for guided tours: not built yet. (Nightlife booking is built; see the Nightlife section.)
- Search or filters by the new details (tours in French, festivals this month): not built yet.
- The partner form text for prices, amenities and visit details is in English and Arabic only; the other 8 languages show English.
