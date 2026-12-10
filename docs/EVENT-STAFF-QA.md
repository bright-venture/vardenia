# Event Staff: QA test plan

10 December 2026, updated after the first QA run and its fixes (X4, T3, C10, S4, new T9). Tests for the Event Staff section as it works today (see the Event Staff PRD). Run them on staging (dev database) unless a test says otherwise.

## Before you start

- **Accounts:** one guest account with a confirmed email (the test guest in `.env.test-accounts` works), one new guest account you will create during the tests, and one admin account.
- **Emails are real on staging.** Every new request and every cancellation emails all admin and staff users. Tell the team before you start, and write "QA test" in the venue so nobody acts on it.
- **Two browsers or one normal and one private window**, so you can stay signed in as the guest in one and as admin in the other.
- **A phone**, for the mobile tests.
- Mark each test **Pass** or **Fail**, and for a fail write what you saw and take a screenshot.

## 1. Finding the section

| ID  | Test           | Steps                                         | Expected                                                                                                   | Result |
| --- | -------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------ |
| F1  | Menu entry     | Open the site. Open Discover in the top menu. | "Event Staff" is listed after Services, with "Hostesses and waiters for your event". No Coming soon badge. |        |
| F2  | Footer entry   | Scroll to the footer.                         | "Event Staff" is listed under Discover and opens `/event-staff`.                                           |        |
| F3  | Section page   | Open `/event-staff`.                          | "What do you need?" with two cards: Hostesses and Waiters. No listings, no prices, no Book button.         |        |
| F4  | Hostesses card | Click Hostesses.                              | Opens `/event-staff/hostesses`.                                                                            |        |
| F5  | Waiters card   | Go back, click Waiters.                       | Opens `/event-staff/waiters`.                                                                              |        |
| F6  | Wrong address  | Open `/event-staff/bartenders`.               | The "page not found" page, not an error.                                                                   |        |

## 2. Signing in

| ID  | Test                           | Steps                                                                                                  | Expected                                                                                                  | Result |
| --- | ------------------------------ | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | ------ |
| S1  | Signed out                     | Sign out. Open `/event-staff/waiters`.                                                                 | No form. A message asks you to create an account or sign in, with both buttons.                           |        |
| S2  | Sign in brings you back        | From S1, click Sign in and sign in with the test guest.                                                | You land back on the waiters form, not on the home page or Account.                                       |        |
| S3  | Create account brings you back | Sign out. Open `/event-staff/hostesses`, click Create account, register a new guest.                   | After confirming the email, you can get back to the hostesses form.                                       |        |
| S4  | Email not confirmed            | With the new guest from S3, before clicking the confirmation link, try to sign in, then open the form. | Sign-in is refused until the email is confirmed, so the form asks you to sign in. No request can be sent. |        |
| S5  | Partner account                | Sign in as a business owner (partner) only, open the form.                                             | No form: the page asks you to sign in or create a guest account. Nothing breaks.                          |        |

## 3. The form

Signed in as the test guest, on `/event-staff/waiters`.

| ID  | Test                   | Steps                                                                                                         | Expected                                                                                                                                                                    | Result |
| --- | ---------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| R1  | Name and email         | Look at Name and Email.                                                                                       | Filled in from the account, greyed out, cannot be changed.                                                                                                                  |        |
| R2  | Phone filled in        | Look at Phone.                                                                                                | Filled in from the account if the account has a phone; you can change it.                                                                                                   |        |
| R3  | Phone required         | Clear Phone, fill everything else, click Send request.                                                        | The browser stops you and points to Phone. Nothing is sent.                                                                                                                 |        |
| R4  | Phone too short        | Phone "123", click Send.                                                                                      | Not sent. An error asks you to check the form.                                                                                                                              |        |
| R5  | Phone with letters     | Phone "call me", click Send.                                                                                  | Not sent. Error.                                                                                                                                                            |        |
| R6  | Phone formats accepted | Try each, one request each or by editing before sending: `03 123 456`, `+961 3 123 456`, `+33 6 12 34 56 78`. | Each is accepted (any country, 7 to 15 digits).                                                                                                                             |        |
| R7  | Type of event          | Open the list.                                                                                                | Wedding, Private dinner, Corporate event, Other.                                                                                                                            |        |
| R8  | Guests empty or zero   | Guests 0, click Send.                                                                                         | Stopped: guests must be 1 or more.                                                                                                                                          |        |
| R9  | Guests too many        | Guests 6000.                                                                                                  | Stopped: the most is 5,000.                                                                                                                                                 |        |
| R10 | Date in the past       | Try to pick yesterday.                                                                                        | Past days cannot be picked, or the form refuses them.                                                                                                                       |        |
| R11 | Date today             | Pick today.                                                                                                   | Accepted.                                                                                                                                                                   |        |
| R12 | Date empty             | Leave the date empty, click Send.                                                                             | Stopped, points to the date.                                                                                                                                                |        |
| R13 | Start time optional    | Clear Starts at, send.                                                                                        | Accepted.                                                                                                                                                                   |        |
| R14 | Hours                  | Type 0, then 25, then clear it and send.                                                                      | 0 and 25 are refused (1 to 24). Empty is accepted.                                                                                                                          |        |
| R15 | Venue required         | Leave Area or venue empty, send.                                                                              | Stopped.                                                                                                                                                                    |        |
| R16 | Venue one letter       | Venue "a".                                                                                                    | Not sent. Error.                                                                                                                                                            |        |
| R17 | Long notes             | Paste more than 1,000 characters into Anything else.                                                          | Stops at 1,000 characters.                                                                                                                                                  |        |
| R18 | No staff count         | Look at the whole form.                                                                                       | There is no "How many do you need?" field.                                                                                                                                  |        |
| R19 | Next steps note        | Look under the Send request button.                                                                           | A gold box "What happens next" with 4 steps: contact and meeting, quotation by WhatsApp or email, 50% deposit once approved, the rest one day before the event. No amounts. |        |
| R20 | Double click           | Fill the form, double click Send request quickly.                                                             | Only one request is created (one reference, one email). The button shows "Sending..." while it works.                                                                       |        |

## 4. Sending a request

| ID  | Test           | Steps                                                    | Expected                                                                                                                                                                                                                                      | Result |
| --- | -------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| N1  | Send waiters   | Fill the waiters form correctly (venue "QA test"), send. | "Your request has been sent" with an 8-character reference. Note it down.                                                                                                                                                                     |        |
| N2  | Guest email    | Check the guest's inbox.                                 | An email with the reference, date, guests and venue, in the language the site was in.                                                                                                                                                         |        |
| N3  | Team email     | Check an admin or staff inbox.                           | "[Vardenia] Waiters request ..." email with name, email, phone, event, date, venue, notes and an "Open it in the admin" link. The event type reads as on the form (for example "Corporate event", never "corporate"). No "Staff wanted" line. |        |
| N4  | Admin link     | Click the link in the team email.                        | Opens that request in the admin (sign in as admin if asked).                                                                                                                                                                                  |        |
| N5  | Send hostesses | Repeat N1 to N3 on the hostesses form.                   | Same, with "Hostesses" everywhere.                                                                                                                                                                                                            |        |
| N6  | Many requests  | Send 3 requests in a row.                                | All three are created, each with its own reference.                                                                                                                                                                                           |        |

## 5. The guest's Account page

| ID  | Test             | Steps                                       | Expected                                                                                        | Result |
| --- | ---------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------ |
| A1  | Requests listed  | Open Account.                               | An "Event staff requests" list, newest first, with role, date, reference and status "Received". |        |
| A2  | Only my requests | Sign in as a different guest, open Account. | The first guest's requests are not shown.                                                       |        |
| A3  | No requests      | A guest who never sent one opens Account.   | No Event Staff block at all. Nothing broken.                                                    |        |

## 6. Cancelling

| ID  | Test                            | Steps                                                                                                                   | Expected                                                                                          | Result |
| --- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------ |
| C1  | Button shown                    | On Account, look at a "Received" request.                                                                               | A "Cancel request" button.                                                                        |        |
| C2  | Keep it                         | Click Cancel request, then Keep it.                                                                                     | Nothing changes, still Received.                                                                  |        |
| C3  | Cancel                          | Click Cancel request, then Yes, cancel.                                                                                 | Status becomes Cancelled, the button disappears.                                                  |        |
| C4  | Team told                       | Check an admin inbox.                                                                                                   | "[Vardenia] Waiters request ... cancelled by the guest".                                          |        |
| C5  | Admin shows it                  | Open the request in the admin.                                                                                          | Status Cancelled.                                                                                 |        |
| C6  | In contact can cancel           | Admin sets another request to Contacted. Guest refreshes Account and cancels it.                                        | Works the same as C3.                                                                             |        |
| C7  | Confirmed cannot cancel         | Admin sets a request to Confirmed. Guest refreshes Account.                                                             | No Cancel button.                                                                                 |        |
| C8  | Declined cannot cancel          | Admin sets a request to Declined.                                                                                       | No Cancel button.                                                                                 |        |
| C9  | Cancel twice                    | Open Account in two tabs, cancel in the first, then click Yes, cancel in the second.                                    | No error. It stays Cancelled, and the team gets only one cancellation email.                      |        |
| C10 | Cancel after the team confirmed | Open Account (request is In contact). In admin set it to Confirmed. Back in the old tab, click Cancel then Yes, cancel. | "This request can no longer be cancelled online. Please contact us." The request stays Confirmed. |        |

## 7. The team's side (admin)

| ID  | Test                   | Steps                                                                                                                                                        | Expected                                                                                                                                  | Result |
| --- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| T1  | List                   | Admin > Bookings > Staff requests.                                                                                                                           | Reference, role, date, guests, name, status for each request.                                                                             |        |
| T2  | Open one               | Open a request.                                                                                                                                              | All the guest's details. Phone filled in. No "Staff wanted" field (it only shows on old requests that had one).                           |        |
| T3  | Contacted              | Set status to Contacted, save. Open the status list.                                                                                                         | Saved. Guest's Account shows "In contact". No email to the guest. The list offers New, Contacted, Confirmed, Declined, never Cancelled.   |        |
| T4  | Confirmed email        | Set to Confirmed, save.                                                                                                                                      | Guest gets a "Confirmed" email in their language with reference, date and venue. Account shows Confirmed.                                 |        |
| T5  | Declined email         | On another request set Declined, save.                                                                                                                       | Guest gets a "Declined" email inviting a new request for another date. Account shows Declined.                                            |        |
| T6  | Save again             | Open the Confirmed request, change only the internal notes, save.                                                                                            | No new email to the guest.                                                                                                                |        |
| T7  | Internal notes private | Write internal notes. Check the guest's Account and emails.                                                                                                  | The guest never sees the notes.                                                                                                           |        |
| T8  | Guest cannot edit      | As the guest, try opening `/admin`.                                                                                                                          | No access to staff requests.                                                                                                              |        |
| T9  | Team cannot cancel     | As admin, open a Contacted request and look for Cancelled in the status list. Ask the developer to try setting Cancelled through the API as a staff account. | Cancelled is not offered. The API refuses it: "Only the guest can cancel a request, from their Account page. Set it to Declined instead." |        |

## 8. Admin home alert (waiting more than 24 hours)

This needs a request still on New that was sent more than 24 hours ago. Send one and test the next day, or ask the developer to date one back on the dev database.

| ID  | Test           | Steps                                       | Expected                                                                                                   | Result |
| --- | -------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------ |
| H1  | Under 24 hours | Send a request now. Open the admin home.    | Not listed yet.                                                                                            |        |
| H2  | Over 24 hours  | Next day, open the admin home.              | Listed under Bookings: "Event Staff [ref]: waiters for [name], not answered", with how long it has waited. |        |
| H3  | Event far away | The event is more than 7 days away.         | Amber, tells you to call or email the guest then set Contacted.                                            |        |
| H4  | Event soon     | The event is within 7 days.                 | Red.                                                                                                       |        |
| H5  | Handled        | Set it to Contacted, reload the admin home. | It disappears from the list.                                                                               |        |
| H6  | Many waiting   | More than 5 waiting requests.               | 5 shown, oldest first, then "N more".                                                                      |        |

## 9. Languages and layout

| ID  | Test               | Steps                                                                | Expected                                                                                                          | Result |
| --- | ------------------ | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------ |
| L1  | French             | Switch the site to French, open both pages and the form.             | Everything in French, including the note under the form and the statuses on Account.                              |        |
| L2  | Arabic             | Switch to Arabic.                                                    | Right to left. The note's gold border is on the right. Text reads correctly (ask an Arabic speaker).              |        |
| L3  | Urdu               | Switch to Urdu.                                                      | Right to left, like Arabic.                                                                                       |        |
| L4  | Other languages    | Quick look in Spanish, Portuguese, Russian, Chinese, Hindi, Bengali. | No English left on the form, the note or the Cancel button. No `eventStaff.` keys showing.                        |        |
| L5  | Email language     | Send a request with the site in French. Admin confirms it.           | Both guest emails are in French. Team emails stay in English.                                                     |        |
| L6  | Mobile             | On a phone, open the form, fill it, send, open Account, cancel.      | Everything fits the screen, no sideways scrolling, buttons easy to tap. Phone keyboard opens for the Phone field. |        |
| L7  | Tablet and desktop | Check the form at tablet and desktop widths.                         | Fields line up in rows, note box full width under the button.                                                     |        |

## 10. Rules and safety

| ID  | Test              | Steps                                                                   | Expected                                                                                                                             | Result |
| --- | ----------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| X1  | No prices         | Read every Event Staff page and email.                                  | No price or amount anywhere (the 50% rule is fine).                                                                                  |        |
| X2  | Search engines    | Open `/sitemap.xml`.                                                    | The Event Staff pages are listed.                                                                                                    |        |
| X3  | Too many requests | Send more than 20 requests within one minute (developer can script it). | After 20, the site asks you to wait.                                                                                                 |        |
| X4  | Session expired   | Open the form, sign out in another tab, then send.                      | Not sent. "You have been signed out, so the request was not sent." with a "Sign in again" link back to the form. Nothing is created. |        |
| X5  | Deleted account   | Delete the new guest account from S3 (Account > delete).                | The account goes, and their requests are handled with it. No error in the admin list.                                                |        |

## Clean-up after testing

- In the admin, set every QA test request to Declined or Cancelled, or ask the developer to delete them from the dev database.
- Tell the team the QA emails are over.
