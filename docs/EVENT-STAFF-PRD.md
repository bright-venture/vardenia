# Event Staff: product requirements

Version 2, 10 December 2026. Opened on the website the same day. Version 2 adds the status emails to the guest, cancelling from the Account page and the admin home alert (decisions D1, D2 and D4).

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
   **Received**, **In contact**, **Confirmed**, **Declined** or **Cancelled**.
8. **Hear the answer.** When the team sets **Confirmed** or **Declined**, the guest gets an email in their language with the reference, date and venue:
   - Confirmed: the team has arranged the staff and will be in touch with any last details.
   - Declined: the team could not arrange staff; the guest is invited to send a new request for another date.
9. **Cancel if plans change.** While the request is still **Received** or **In contact**, the Account page shows **Cancel request**. The guest is asked once ("Cancel this request?", Yes, cancel / Keep it). The status becomes **Cancelled** and the team is emailed. A **Confirmed** request cannot be cancelled online, because staff may already be booked: the guest contacts the team.

## 4. The team's side

1. **Email alert.** Every admin and staff user gets a plain-text email with all the details and a link to the request in the admin.
2. **Admin.** Requests are under **Bookings > Staff requests**. The list shows the reference, hostesses or waiters, date, guests, name and status.
3. **Work the request.** The team calls or emails the guest, finds the staff and agrees the price.
4. **Update the status** as it moves on:
   - **New:** just arrived (the guest sees "Received").
   - **Contacted:** the team has been in touch ("In contact").
   - **Confirmed:** staff arranged ("Confirmed").
   - **Declined:** cannot be arranged ("Declined").
   - **Cancelled:** set by the guest from their Account page, never by the team.
5. **Emails that follow the status.** Setting Confirmed or Declined emails the guest. A guest cancelling emails every admin and staff user ("cancelled by the guest") so nobody keeps arranging staff for it. Saving notes, or saving the same status again, sends nothing.
6. **Admin home alert.** A request still **New** more than **24 hours** after it was sent is listed under Bookings on the admin home, oldest first (up to 5, then "N more"), with how long the guest has waited:
   - Red when the event is within 7 days, or already past (then: set it to Declined).
   - Amber otherwise: call or email the guest, then set it to Contacted.
7. **Internal notes** are for the team only. The guest never sees them.

## 5. Rules

- Only a signed-in guest with a confirmed email can send a request. Name and email always come from the account, never from the form.
- A guest can see only their own requests. Only the team can change a request, except that the guest may cancel their own while it is New or Contacted.
- The date cannot be in the past.
- No prices anywhere on the website. Quotes are given by the team.
- Sending is rate-limited (20 requests a minute per account) against abuse.
- If an email fails, the request is still saved. A lost email can be recovered from the admin list; a lost request could not.
- When a guest deletes their account, their requests are handled with the rest of their data.
- The section can be closed again with one switch in the code (`EVENT_STAFF_COMING_SOON` in `packages/core/src/sections.ts`). That brings back the Coming soon badge and notice, hides the forms and removes the pages from the sitemap.

## 6. Languages

The pages, form, statuses, the Cancel button and every email to the guest are in all 10 site languages, in the language the guest used to send the request. The team's emails and the admin home are in English.

## 7. Not included today

1. **The guest cannot change** a request online (only cancel it). To change the date or numbers they contact the team, or cancel and send a new one.
2. **Only two roles**, hostesses and waiters. No bartenders, ushers, valet or cleaning staff.
3. **No quote or payment on the site.** Price and payment are handled offline.
4. **No team member is assigned** to a request. Anyone in the team can pick it up.

## 8. Decisions for the owner

| #   | Question                                                                               | Decision                                           |
| --- | -------------------------------------------------------------------------------------- | -------------------------------------------------- |
| D1  | Email the guest when the team sets Confirmed or Declined?                              | **Built** (version 2)                              |
| D2  | Let the guest cancel from their Account page while it is still Received or In contact? | **Built** (version 2)                              |
| D3  | Add more roles (bartenders, ushers)?                                                   | Open. Suggested: later, once demand is clear       |
| D4  | Flag requests left on New for more than 24 hours on the admin home?                    | **Built** (version 2)                              |
| D5  | Should the team's alert also go to a shared address (for example events@)?             | Open. Suggested: only if one person handles events |

## 9. Going live

The Cancelled status needs one database change: a new value on the request status list. It ships as the migration `20261210_100000_staff_request_cancelled`, which runs by itself on the next production deploy. The development database needs the same value added once before cancelling can be tried there.
