# Event Staff: product requirements

Final, 10 December 2026. How Event Staff works on the website today.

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

1. **Find it.** "Event Staff" is in the Discover menu, after Services, with no Coming soon badge. It has its own page at `/event-staff`.
2. **Choose what they need.** The page asks "What do you need?" and offers two cards:
   - **Hostesses:** welcome your guests, guide them and look after the room.
   - **Waiters:** serve food and drinks to your guests.
3. **Sign in.** Each card opens a request page (`/event-staff/hostesses` or `/event-staff/waiters`).
   - Signed out: the page asks them to create an account or sign in, then brings them back to the form.
   - Email not confirmed yet: the page asks them to confirm it first.
4. **Fill in the form.** Name and email come from the account. The phone is filled in from the account, can be changed, and is required: the team arranges everything by phone.

   | Field               | Required | Rule                                              |
   | ------------------- | -------- | ------------------------------------------------- |
   | Type of event       | Yes      | Wedding, Private dinner, Corporate event, Other   |
   | Guests at the event | Yes      | 1 to 5,000                                        |
   | Date                | Yes      | Today or later (Beirut time)                      |
   | Starts at           | No       | A time, HH:MM                                     |
   | How many hours      | No       | 1 to 24                                           |
   | Area or venue       | Yes      | Free text                                         |
   | Phone               | Yes      | So the team can call. 7 to 15 digits, any country |
   | Anything else       | No       | Up to 1,000 characters                            |

5. **Read what happens next.** A highlighted note under the Send button explains the steps before the guest sends:
   1. Once the request is sent, the team contacts the guest and meets them to understand the event.
   2. The team sends a quotation by WhatsApp or email.
   3. Once the guest approves it, a 50% deposit confirms the booking.
   4. The rest is settled one day before the event.
6. **Send.** The page confirms "Your request has been sent" with a **reference** (8 characters, like the booking references).
7. **Email copy.** The guest gets an email in their own language with the reference, date, guests and venue.
8. **Follow it.** Their **Account** page lists their Event Staff requests, newest first, with the status:
   **Received**, **In contact**, **Confirmed**, **Declined** or **Cancelled**.
9. **Hear the answer.** When the team sets **Confirmed** or **Declined**, the guest gets an email in their language with the reference, date and venue:
   - Confirmed: the team has arranged the staff and will be in touch with any last details.
   - Declined: the team could not arrange staff; the guest is invited to send a new request for another date.
10. **Cancel if plans change.** While the request is still **Received** or **In contact**, the Account page shows **Cancel request**. The guest is asked once ("Cancel this request?", Yes, cancel / Keep it). The status becomes **Cancelled** and the team is emailed. A **Confirmed** request cannot be cancelled online, because staff may already be booked: the guest contacts the team. If the team settles the request while the guest's page is still open, the Cancel button answers "This request can no longer be cancelled online. Please contact us." and nothing changes.

## 4. The team's side

1. **Email alert.** Every admin and staff user gets an email "[Vardenia] Waiters request ABC12345" (or Hostesses) with the reference, name, email, phone, event type and guests, date and hours, venue and notes, and an **Open it in the admin** button. The event type is written as the guest saw it ("Corporate event", not the stored value), in the email and in the admin.
2. **Admin.** Requests are under **Bookings > Staff requests**. The list shows the reference, hostesses or waiters, date, guests, name and status.
3. **Work the request.** The team calls or emails the guest, finds the staff and agrees the price.
4. **Update the status** as it moves on:
   - **New:** just arrived (the guest sees "Received").
   - **Contacted:** the team has been in touch ("In contact").
   - **Confirmed:** staff arranged ("Confirmed").
   - **Declined:** cannot be arranged ("Declined").
   - **Cancelled:** set by the guest from their Account page, never by the team. The admin status list does not offer it (it only shows on a request the guest cancelled), and the server refuses it from any team member: "Only the guest can cancel a request... Set it to Declined instead."
5. **Emails that follow the status.** Setting Confirmed or Declined emails the guest. A guest cancelling emails every admin and staff user ("cancelled by the guest") so nobody keeps arranging staff for it. Saving notes, or saving the same status again, sends nothing.
6. **Admin home alert.** A request still **New** more than **24 hours** after it was sent is listed under Bookings on the admin home, oldest first (up to 5, then "N more"), with how long the guest has waited:
   - Red when the event is within 7 days, or already past (then: set it to Declined).
   - Amber otherwise: call or email the guest, then set it to Contacted.
7. **Internal notes** are for the team only. The guest never sees them.

## 5. Rules

- Only a signed-in guest with a confirmed email can send a request. Name and email always come from the account, never from the form.
- A guest can see only their own requests. Only the team can change a request, except that the guest may cancel their own while it is New or Contacted. Only the guest can set Cancelled; the team uses Declined.
- If the guest's session ends while the form is open, Send does not create anything and says "You have been signed out, so the request was not sent." with a **Sign in again** link back to the form.
- The date cannot be in the past.
- No prices anywhere on the website. Quotes are given by the team.
- Payment terms: 50% deposit once the quotation is approved, the rest one day before the event. Paid to the team, offline, never on the website.
- Sending is rate-limited (20 requests a minute per account) against abuse.
- If an email fails, the request is still saved. A lost email can be recovered from the admin list; a lost request could not.
- When a guest deletes their account, their requests are handled with the rest of their data.
- The section can be closed again with one switch in the code (`EVENT_STAFF_COMING_SOON` in `packages/core/src/sections.ts`). That brings back the Coming soon badge and notice, hides the forms and removes the pages from the sitemap.

## 6. Languages

The pages, form, statuses, the Cancel button and every email to the guest are in all 10 site languages, in the language the guest used to send the request. The team's emails and the admin home are in English.

## 7. Not included

1. **Changing a request online.** The guest can only cancel. To change the date or numbers they contact the team, or cancel and send a new request.
2. **Other roles.** Only hostesses and waiters. No bartenders, ushers, valet or cleaning staff.
3. **Quotes and payment on the site.** Price and payment are agreed with the team, offline.
4. **Assigning a request** to one team member. Anyone in the team can pick it up.

## 8. Open questions

| #   | Question                                                                   | Suggestion                        |
| --- | -------------------------------------------------------------------------- | --------------------------------- |
| Q1  | Add more roles (bartenders, ushers)?                                       | Later, once demand is clear       |
| Q2  | Should the team's alert also go to a shared address (for example events@)? | Only if one person handles events |

## 9. Technical notes

- **Where it lives:** pages under `/event-staff`; requests saved in the **Staff requests** collection; sent through `POST /booking/staff-request` and cancelled through `POST /booking/staff-request/cancel`.
- **Statuses:** new, contacted, confirmed, declined, cancelled. The Cancelled value was added to the development database on 10 December 2026, and reaches production with the migration `20261210_100000_staff_request_cancelled` on the next deploy.
- **Emails:** the guest's copy of a new request, the guest's Confirmed or Declined email, the team's new request alert and the team's cancellation alert. If an email fails, the request or the change is kept and the failure is reported.
- **On or off:** one switch, `EVENT_STAFF_COMING_SOON` in `packages/core/src/sections.ts`.
