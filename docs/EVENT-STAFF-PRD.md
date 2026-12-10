# Event Staff: product requirements

Version 1, 10 December 2026. Opened on the website the same day.

## 1. What Event Staff is

Event Staff lets a guest ask the Vardenia team for **hostesses** or **waiters** for a private event: a wedding, a private dinner, a corporate event or anything else.

It is not like the other sections of the directory:

|                   | Other sections (Stay, Eat & Drink...)      | Event Staff                                  |
| ----------------- | ------------------------------------------ | -------------------------------------------- |
| Listings          | Yes, one page per business                 | **None**                                     |
| Who answers       | The business owner                         | **The Vardenia team**                        |
| Booking           | Dates, times, capacity, confirm or decline | **No booking.** A request form, then a call  |
| Price on the site | No                                         | No. The team quotes by phone or email        |
| Commission        | 10% of what the guest spent                | Not used. The team agrees the price directly |

The website only collects a clear request. Everything after that (finding the staff, agreeing the price, confirming) is done by the team, outside the website.

## 2. Who uses it

- **Guest:** anyone planning an event in Lebanon. They need a Vardenia account with a confirmed email.
- **Vardenia team:** admin and staff users. They receive each request by email, work it in the admin and update its status.

There is no partner or business side.

## 3. The guest's journey

1. **Find it.** "Event Staff" is in the Discover menu with the other sections, and has its own page at `/event-staff`.
2. **Choose what they need.** The page asks "What do you need?" and offers two cards:
   - **Hostesses:** welcome your guests, guide them and look after the room.
   - **Waiters:** serve food and drinks to your guests.
3. **Sign in.** Each card opens a request page (`/event-staff/hostesses` or `/event-staff/waiters`).
   - Signed out: the page asks them to create an account or sign in, then brings them back to the form.
   - Email not confirmed yet: the page asks them to confirm it first.
4. **Fill in the form.** Name and email come from the account. The phone is filled in from the account and can be changed.

   | Field                 | Required | Rule                                            |
   | --------------------- | -------- | ----------------------------------------------- |
   | Type of event         | Yes      | Wedding, Private dinner, Corporate event, Other |
   | Guests at the event   | Yes      | 1 to 5,000                                      |
   | Date                  | Yes      | Today or later (Beirut time)                    |
   | Starts at             | No       | A time, HH:MM                                   |
   | How many hours        | No       | 1 to 24                                         |
   | Area or venue         | Yes      | Free text                                       |
   | How many do you need? | No       | 1 to 500, or "Not sure, advise me"              |
   | Phone                 | No       | So the team can call                            |
   | Anything else         | No       | Up to 1,000 characters                          |

5. **Send.** The page confirms "Your request has been sent" with a **reference** (8 characters, like the booking references).
6. **Email copy.** The guest gets an email in their own language with the reference, date, guests and venue.
7. **Follow it.** Their **Account** page lists their Event Staff requests, newest first, with the status:
   **Received**, **In contact**, **Confirmed** or **Declined**.

## 4. The team's side

1. **Email alert.** Every admin and staff user gets a plain-text email with all the details and a link to the request in the admin.
2. **Admin.** Requests are under **Bookings > Staff requests**. The list shows the reference, hostesses or waiters, date, guests, name and status.
3. **Work the request.** The team calls or emails the guest, finds the staff and agrees the price.
4. **Update the status** as it moves on:
   - **New:** just arrived (the guest sees "Received").
   - **Contacted:** the team has been in touch ("In contact").
   - **Confirmed:** staff arranged ("Confirmed").
   - **Declined:** cannot be arranged ("Declined").
5. **Internal notes** are for the team only. The guest never sees them.

## 5. Rules

- Only a signed-in guest with a confirmed email can send a request. Name and email always come from the account, never from the form.
- A guest can see only their own requests. Only the team can change a request.
- The date cannot be in the past.
- No prices anywhere on the website. Quotes are given by the team.
- Sending is rate-limited (20 requests a minute per account) against abuse.
- If an email fails, the request is still saved. A lost email can be recovered from the admin list; a lost request could not.
- When a guest deletes their account, their requests are handled with the rest of their data.
- The section can be closed again with one switch in the code (`EVENT_STAFF_COMING_SOON` in `packages/core/src/sections.ts`). That brings back the Coming soon badge and notice, hides the forms and removes the pages from the sitemap.

## 6. Languages

The pages, form, statuses and the guest's email are in all 10 site languages. The team's alert email is in English.

## 7. Not included today

These are gaps in version 1, for a decision:

1. **No email when the status changes.** The guest only sees "Confirmed" or "Declined" if they open their Account page.
2. **The guest cannot cancel or change** a request online. They must contact the team.
3. **Only two roles**, hostesses and waiters. No bartenders, ushers, valet or cleaning staff.
4. **No quote or payment on the site.** Price and payment are handled offline.
5. **No team member is assigned** to a request. Anyone in the team can pick it up.
6. **No reminders** for requests left on "New".

## 8. Decisions for the owner

| #   | Question                                                                                         | Suggestion                           |
| --- | ------------------------------------------------------------------------------------------------ | ------------------------------------ |
| D1  | Email the guest when the team sets Confirmed or Declined?                                        | Yes, a short email in their language |
| D2  | Let the guest cancel a request from their Account page while it is still Received or In contact? | Yes                                  |
| D3  | Add more roles (bartenders, ushers)?                                                             | Later, once demand is clear          |
| D4  | Flag requests left on New for more than 24 hours on the admin home, like unanswered bookings?    | Yes                                  |
| D5  | Should the team's alert also go to a shared address (for example events@)?                       | Only if one person handles events    |
