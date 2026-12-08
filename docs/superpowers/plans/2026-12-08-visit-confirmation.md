# Visit Confirmation by QR Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** After a visit at any place that takes bookings (restaurants, hotels, guest houses), the venue enters the bill, the guest scans a QR on the venue's screen to approve it, the booking becomes `completed`, and billing follows. No guest receipts, no "Did you go?" email.

**Architecture:** A new pure core module (`packages/core/src/visit-confirmation.ts`) holds the stages and the 24-hour windows. A web service (`lib/visit-confirmation.ts`) signs the QR token and runs the scan, the auto-complete and the problem report. The owner no longer sets `completed`: they enter an amount (`amount`), and only the guest's scan (or the 24-hour auto-complete, or staff) moves the booking to `completed`. The scan also writes `guestAnswer: 'came'`, so the passport, reviews and dispute logic keep working untouched.

**Tech Stack:** TypeScript, Payload CMS 3, Next.js (read `node_modules/next/dist/docs/` before touching routing), Postgres, vitest (`pnpm --filter @vardenia/core exec vitest run <file>`, `pnpm --filter @vardenia/web exec vitest run <file>`), next-intl (10 locales), Netlify scheduled functions.

**Spec:** The agreed flow of 8 December 2026 (this conversation). The ten steps are restated under Global Constraints. There is no separate spec file.

## Global Constraints

- **Do not commit anything.** No `git commit`, no `git add`. Every change stays in the working tree; the lead commits. (Direct instruction, repeated 8 Dec 2026.)
- Nothing touches production. The migration is written and tested, never applied by us. Netlify applies it on the lead's deploy.
- **All services with booking:** restaurants, hotels, guest houses (core `isServiceListing`). Places without booking have no after-visit flow at all, and nothing here may add one.
- Stamp, passport and points are **left alone**. The scan writes `guestAnswer: 'came'` and `guestAnsweredAt`, exactly what "Did you go? / I came" wrote, so `stampStateOf` and reviews behave as today. Auto-complete writes no `guestAnswer`. No points code is written.
- The flow (verbatim from the lead):
  1. Booking made and confirmed (unchanged).
  2. The visit happens. The owner's "Enter the bill" appears only once the booking's end time has passed (the existing `isRetrospective` rule).
  3. The venue enters the bill (USD, the existing `amount` field). A QR appears. The booking is still `confirmed`: "awaiting scan".
  4. The guest scans, signed in as the booking's own customer.
  5. The scan approves: `completed`, amount locked, the guest sees the amount on screen with a "Report a problem" button.
  6. The guest gets an email: visit recorded, amount paid, "Something wrong? Report it". No mention of points.
  7. Afterwards: reviews open (booking `completed`), as today.
  8. The guest can report a problem **within 24 hours** of completion. A report freezes billing until staff decide.
  9. If the guest never scans, **24 hours after the bill was entered** the booking auto-completes at the owner's amount, and the guest gets an email: "you did not scan, your booking was completed; next time scan the QR code on the owner's screen to earn points".
  10. Billing: commission on the locked amount, one line per completed visit.
- **No-show:** whenever an owner marks a booking `no-show`, the guest always gets an email saying so, with a one-tap "I did come" that flags the booking for staff. Nothing else (no 30-minute wait, no owner reversal window; deferred).
- Currency is USD only (the existing `amount` field). LBP entry is deferred.
- Only the booking's own signed-in customer can scan. Anyone else is refused. A link preview or scanner has no session and changes nothing.
- The QR token is single-purpose, HMAC-signed with `PAYLOAD_SECRET`, names the booking and the exact amount in cents, and stops working when the amount changes or the booking is no longer awaiting a scan.
- Statements list one line per completed visit: booking reference, visit date, guest as first name and last initial, amount, commission rate, commission; reported and unconfirmed visits are listed apart and excluded from the total until staff decide.
- New text goes in all 10 locales. Non-English copy needs native review (say so in the final report).
- Never edit tokens or Tailwind config. Never remove map or location code.
- The dev database is shared: create nothing permanent, clean up what you create.

**Execution order (preflight ruling): 1, 2, 3, 6, 4, 5, 7, 8, 9.** Task 6 runs before Task 4 because the scan service sends the email Task 6 builds.

## Review Focus

- **Wrong person:** a signed-in customer who is not the booking's customer scans the code: refused, nothing changes. A signed-out visitor (or a link-preview bot) opens it: nothing changes. (Task 4)
- **Double scan and stale code:** scanning twice completes once and answers "already confirmed". After the owner changes the amount, the old code is refused and the new one works. (Task 4)
- **Boundaries:** auto-complete at exactly 24 h minus one minute does nothing, at 24 h does it. A report at 23 h 59 m works, at 24 h 01 m is refused. Both windows count from the right instant (bill entered, completion). (Task 1, 6, 7)
- **Owner cannot self-complete:** an owner PATCH to `status: 'completed'` is refused 403; an owner PATCH changing `amount` after the booking is `completed` is refused; before the end time, entering a bill is refused. (Task 3)
- **Money:** a reported booking is not billed until staff set a decision; an auto-completed booking is billed at the owner's amount; an amount of 0 is refused to the owner. (Task 8)

---

### Task 1: Pure rules (core)

**Files:**

- Create: `packages/core/src/visit-confirmation.ts`, `packages/core/src/visit-confirmation.test.ts`
- Modify: `packages/core/src/attendance.ts` (+ `attendance.test.ts`), `packages/core/src/index.ts`
- Modify (keeps web typecheck green once the union grows): `apps/web/src/lib/attendance.ts` (`MISMATCH_TEXT` gets a `'guest-reported'` entry: "The guest reported a problem with the visit. The booking is"), and any other `Record<AttendanceMismatch, …>` the typecheck names (for example `components/admin/BookingDispute.tsx`)

**Interfaces:**

- Produces: `CONFIRM_WITHIN_HOURS = 24`, `REPORT_WITHIN_HOURS = 24`.
- Produces: `type VisitStage = 'before-bill' | 'awaiting-scan' | 'confirmed' | 'closed'` and `visitStage(facts: { status: BookingStatus; end: Date; amount: number | null | undefined; visitConfirmedAt: Date | null | undefined }, now: Date): VisitStage` (`before-bill`: confirmed, end passed or not, no amount; `awaiting-scan`: confirmed with an amount and no `visitConfirmedAt`; `confirmed`: `completed` with `visitConfirmedAt`; `closed`: anything else).
- Produces: `shouldAutoComplete(facts: { status; amount; amountEnteredAt: Date | null | undefined; visitConfirmedAt }, now: Date): boolean` (true only for confirmed, amount > 0, entered at least 24 h ago, not confirmed).
- Produces: `canReportProblem(facts: { status; visitConfirmedAt: Date | null | undefined; problemReportedAt: Date | null | undefined }, now: Date): boolean` (completed, confirmed less than 24 h ago, not already reported).
- Modifies: `AttendanceMismatch` gains `'guest-reported'`; `attendanceMismatch` returns it when `problemReportedAt` is set and no `verdict`. `AttendanceFacts` gains `problemReportedAt?: Date | null`.

- [ ] **Step 1: Write failing tests** with the boundary cases from Review Focus: `shouldAutoComplete` at 23:59 and 24:00 after `amountEnteredAt`; `canReportProblem` at 23:59 and 24:01; `visitStage` for each stage; `attendanceMismatch` returns `'guest-reported'` with a report and none with a `verdict`.
- [ ] **Step 2: Run both test files; expect FAIL.**
- [ ] **Step 3: Implement** the signatures above, pure and clock-injected like the rest of `core`; export from `index.ts`.
- [ ] **Step 4: Run both files plus `booking-fees.test.ts`; expect PASS.**
- [ ] **Step 5:** Leave uncommitted. `pnpm --filter @vardenia/core typecheck`; expect no errors.

### Task 2: Schema and migration

**Files:**

- Modify: `apps/web/src/collections/Bookings.ts` (three fields, amount access), `apps/web/src/payload-types.ts`
- Create: `apps/web/src/migrations/20261209_100000_visit_confirmation.ts` (hand-written), register in `apps/web/src/migrations/index.ts`
- Test: `apps/web/src/migrations-sql/visit-confirmation.test.ts` (follow `restaurant-capacity-skip.test.ts`), `apps/web/src/collections/access-policy.test.ts`

**Interfaces:**

- Produces: `bookings.visitConfirmedAt` (date, staff-readable and guest/owner-readable like `guestAnsweredAt`, written by the server only), `bookings.visitConfirmedBy` (`'scan' | 'auto'`, same access), `bookings.problemReportedAt` (date, server only, readable by staff and the owner of the listing).
- Changes: `amount` update access becomes `ownerUntilConfirmed`: staff always; a partner of the listing only while the booking is not `completed` (replaces `venueOnceOrStaff`, which allowed one entry only). `stampAmountEnteredAt` already re-stamps on a changed amount.

- [ ] **Step 1: Write failing tests**: the migration is registered last, sets `lock_timeout`, uses `IF NOT EXISTS`, and `down` drops the columns and the enum; the access-policy test lists the three new fields with their rules and the new `amount` rule (owner may edit on a confirmed booking, not on a completed one).
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement.** Columns `visit_confirmed_at timestamptz`, `visit_confirmed_by` (enum `enum_bookings_visit_confirmed_by`: `scan`, `auto`), `problem_reported_at timestamptz` on `payload.bookings`, plus the same on `_bookings_v` only if bookings are versioned (check; they are not expected to be). Update `payload-types.ts` by hand to match. Add the field definitions in a collapsible "Visit confirmation" group next to "Did the guest come?".
- [ ] **Step 4: Run the test files and `pnpm --filter @vardenia/web typecheck`; expect PASS.**
- [ ] **Step 5:** Not applied; leave uncommitted.

### Task 3: The owner cannot complete; the bill rule

**Files:**

- Modify: `packages/core/src/booking.ts` (`ACTOR_TARGETS.owner` loses `'completed'`; `availableActions` follows), `apps/web/src/hooks/guardBookingWrite.ts`
- Test: `packages/core/src/booking.test.ts`, `apps/web/src/hooks/guardBookingWrite.test.ts` (and the existing restaurant, nights, price guard tests that move a booking to `completed` as an owner)

**Interfaces:**

- Changes: an owner PATCH to `status: 'completed'` throws `APIError` 403. Staff may still complete.
- Replaces the "owner marking a visit done must send an amount" branch (guard, around line 292) with: an owner PATCH whose body changes `amount` on a `confirmed` booking is allowed only if the booking's end has passed (same wording as the existing "has not happened yet" error) and the new amount is a finite number greater than 0 and at most 1,000,000; on a `completed` booking it is refused 403.
- The context flags `context.visitConfirmed === true` (set only by Task 4's service) and `context.autoCompleted === true` (set only by Task 7's job) allow `confirmed → completed` with no user and access overridden. Check how `guardBookingWrite` derives the actor when `req.user` is absent and make the two flags the explicit, tested way through: with a flag it passes (and the amount must already be set and > 0); without a flag and without a user it is refused as today.

- [ ] **Step 1: Write failing tests**: owner to `completed` is 403 for a restaurant, a hotel and a guest house; owner sets `amount: 84` after the end: passes; before the end: 400; `amount: 0` and `amount: -1`: 400; on a completed booking: 403; `availableActions('owner', 'confirmed', true)` has no `completed`.
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement** as above. Update every existing test that completed as an owner to complete as staff or by the new path.
- [ ] **Step 4: Run `pnpm --filter @vardenia/core exec vitest run` and `pnpm --filter @vardenia/web exec vitest run src/hooks src/collections src/lib/booking-service*`; expect PASS.**
- [ ] **Step 5:** Typecheck both packages; leave uncommitted.

### Task 4: The QR token and the scan

**Files:**

- Create: `apps/web/src/lib/visit-confirmation.ts`, `apps/web/src/lib/visit-confirmation.test.ts`
- Create: `apps/web/src/app/booking/visit/confirm/route.ts` (+ `route.test.ts`, follow `app/booking/request/route.test.ts`)
- Create: `apps/web/src/app/(frontend)/[locale]/confirm/[token]/page.tsx`, `apps/web/src/components/VisitConfirmer.tsx`

**Interfaces:**

- Produces: `visitToken(booking: { id: number | string; amount: number; amountEnteredAt: string }): string` and `readVisitToken(token: string): { id: number; cents: number; enteredAt: number } | null` (HMAC with the `PAYLOAD_SECRET`, purpose string `:visit`, constant-time compare, like `attendanceToken`).
- Produces: `visitConfirmUrl(token: string, locale: Locale): string` (`/confirm/<token>`, locale-prefixed like `visitPageUrl`).
- Produces: `confirmVisit({ payload, token, customerId, now }): Promise<{ ok: true; amount: number; businessName: string; already: boolean } | { ok: false; code: 'invalid' | 'not-yours' | 'stale' | 'not-awaiting' }>`. It loads the booking with access overridden; `invalid` bad token; `not-yours` booking's customer differs from `customerId`; `stale` the token's cents or `amountEnteredAt` differ from the stored ones; a booking already completed by scan returns `{ ok: true, already: true }`; otherwise it must be `confirmed` with `visitStage === 'awaiting-scan'`, else `not-awaiting`. On success one `payload.update` with `overrideAccess: true`, `context: { visitConfirmed: true }`, where `{ id equals, status equals 'confirmed', visitConfirmedAt exists false }` makes a double scan write once, setting `status: 'completed'`, `visitConfirmedAt: now`, `visitConfirmedBy: 'scan'`, `guestAnswer: 'came'`, `guestAnsweredAt: now`.
- Route: `POST /booking/visit/confirm` with `{ token }`, customer session required (401 otherwise, use the session helper the `/booking/request` route uses), calls `confirmVisit`, answers JSON, `cache-control: no-store`, rate-limited like the other booking routes.
- Page: signed-out visitors are sent to sign in with `next` set to the page (same pattern as the booking form); signed in, the page renders `VisitConfirmer`, a client component that POSTs once on mount (idempotent, so a double mount is safe) and shows the amount and the place, or the refusal in plain words. It calls `sendVisitEmail(payload, id, 'recorded')` from the service on a fresh completion only (not on `already`). No "Report a problem" button here: Task 7 adds it with the report page.

- [ ] **Step 1: Write failing tests** for Review Focus "Wrong person" and "Double scan and stale code": token round-trip and tamper; `confirmVisit` for the owner of the booking succeeds and writes the five fields; a second call returns `already: true` and does not write again; another customer is `not-yours` and nothing is written; changed amount makes the old token `stale`; a booking not yet `confirmed` or with no amount is `not-awaiting`; route returns 401 without a session. Use the existing fake-payload test style from `attendance.test.ts`.
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement** the service, route, page and client component as above.
- [ ] **Step 4: Run the new tests and `pnpm --filter @vardenia/web typecheck`; expect PASS.**
- [ ] **Step 5:** Leave uncommitted.

### Task 5: The owner's screen: enter the bill, show the QR

**Files:**

- Modify: `apps/web/src/components/BookingActions.tsx` (+ `BookingActions.test.tsx`), the partner dashboard page that renders it (`app/(frontend)/[locale]/partner/(dashboard)/page.tsx`), `apps/web/src/lib/session.ts` only if the booking row needs new fields
- Modify: `packages/i18n/src/messages/*.json` (partner namespace)

**Interfaces:**

- Consumes: `visitStage`, `visitToken`, `visitConfirmUrl`, `lib/qr-image.ts` (the existing QR renderer; use it, add no new library).
- Changes: the "Mark as done" button and its amount step become **"Enter the bill"**: an amount field (USD, `readSpent`), saved with a `PATCH` of `{ amount }` only. The server passes the card `stage`, the amount and, when `awaiting-scan`, the QR as an image data URL generated on the server.
- Awaiting scan: shows the QR large, the amount, "Waiting for the guest to scan. It completes by itself at <time>" (24 h after `amountEnteredAt`, in Beirut time) and a "Change the amount" action that re-enters the field and shows the new QR.
- Completed: shows "Confirmed by the guest" or "Completed without a scan", the amount and the time. "Did not arrive" stays as it is (asks once).
- New message keys (`enterBill`, `billAmountLabel`, `billAwaitingScan`, `billCompletesAt`, `billChange`, `billConfirmedByScan`, `billCompletedWithoutScan`, `billSave`) in all 10 locales.

- [ ] **Step 1: Write failing tests**: a confirmed, ended booking with no amount shows "Enter the bill" and no QR; with an amount shows the QR image and the "completes at" line; a completed booking shows the right confirmed line for `scan` and `auto`; the component never offers a "Mark as done".
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement.** The QR is generated in the server component that renders the card, so the token never has to be built in the browser.
- [ ] **Step 4: Run the component tests, the locale-parity test (all 10 locales have the keys), and typecheck; expect PASS.**
- [ ] **Step 5:** Leave uncommitted. Report that browser checks at 375 px and desktop are still open.

### Task 6: The emails (visit recorded, completed without a scan, no-show)

**Files:**

- Create: `apps/web/src/lib/visit-email.ts`, `apps/web/src/lib/visit-email.test.ts` (all 10 locales, like `attendance-email.ts`)
- Modify: `apps/web/src/lib/booking-email.ts` (`outcomeFor`: `confirmed → no-show` gives `'no-show'`), `apps/web/src/hooks/notifyBookingStatus.ts`

**Interfaces:**

- Produces: `sendVisitEmail(payload: Payload, bookingId: number, kind: 'recorded' | 'auto' | 'no-show'): Promise<void>` (loads the booking and customer, builds the links, sends, never throws, reports through `reportError`); Tasks 4 and 7 call it.
- Produces: `visitEmailContent(kind: 'recorded' | 'auto' | 'no-show', args: { locale; place; when; amount?: number; reportUrl?: string; cameUrl?: string; reference }): { subject; html; text }`.
  - `recorded`: the visit was recorded, the amount paid, "Something wrong? Report it" link (valid 24 h, says so). No points wording.
  - `auto`: "You did not scan, your booking was completed. Make sure next time to scan the QR code on the owner's screen to earn points", plus the same report link.
  - `no-show`: "The venue marked your booking as not attended. If you did come, tell us", with a one-tap "I did come" link.
- The "completed" invitation email that `notifyBookingStatus` sends today on `confirmed → completed` is **replaced**: the scan path sends `recorded` (from the service, Task 4) and the auto path sends `auto` (Task 7); the hook must not send a second email for them (use `context.visitConfirmed` / `context.autoCompleted`, as `autoDeclined` already does). Staff completing by hand keep today's invitation.
- A no-show always emails the guest, whoever sets it (owner or staff). The venue is not emailed about it.

- [ ] **Step 1: Write failing tests**: each kind renders in all 10 locales without leaking English in non-English locales (the existing helper pattern), the report link and the "I did come" link are present, `recorded` contains the amount and no "points"; `outcomeFor('confirmed','no-show')` is `'no-show'`; a scan completion sends one email, not two.
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement.** The two links use signed tokens (reuse `attendanceToken`/`bookingIdFromToken`; the report and "I did come" pages are Task 7).
- [ ] **Step 4: Run the new test, `booking-email.test.ts`, `notifyBookingStatus` tests; expect PASS.**
- [ ] **Step 5:** Leave uncommitted.

### Task 7: Auto-complete and the problem report

**Files:**

- Create: `apps/web/src/app/booking/visit/auto-complete/route.ts` (+ test), `netlify/functions/auto-complete-visits.mts` (schedule `*/15 * * * *`, copy `expire-bookings.mts`), the report route `apps/web/src/app/booking/visit/report/route.ts` and page `apps/web/src/app/(frontend)/[locale]/report/[token]/page.tsx`
- Modify: `apps/web/src/lib/visit-confirmation.ts` (+ tests), `apps/web/src/lib/attendance.ts` (`alertTeam` text for `'guest-reported'`), `apps/web/src/hooks/markAttendanceDispute.ts`

**Interfaces:**

- Produces: `autoCompleteVisits(payload, now = new Date()): Promise<{ completed: number; failed: number }>`: finds `confirmed` bookings with `amount > 0`, `amountEnteredAt <= now - 24 h` and no `visitConfirmedAt` (batch of 20, oldest first), and for each, in one conditional `payload.update` (`status equals 'confirmed'` and `visitConfirmedAt exists false`), writes `status: 'completed'`, `visitConfirmedAt`, `visitConfirmedBy: 'auto'`, with `context: { autoCompleted: true }`, then sends the `auto` email. No `guestAnswer`.
- Produces: `reportProblem({ payload, token, customerId?, now }): Promise<'recorded' | 'already' | 'closed' | 'not-found'>`: the booking must be `completed` with `visitConfirmedAt`, `canReportProblem` true, sets `problemReportedAt: now`, then `alertTeam(payload, id, 'guest-reported')`. The route takes the signed `attendanceToken` (so the email link works without a sign-in) **or** a customer session (the button on the confirmation screen and the account page).
- `markAttendanceDispute` passes `problemReportedAt` to `attendanceMismatch`, so `attendanceDisputed` is true while a report is undecided.
- "I did come" (no-show email) reuses the existing `recordGuestAnswer(…, 'came')`, which already flags `guest-says-came` for staff; its window (30 days) is unchanged.

- [ ] **Step 1: Write failing tests**: Review Focus "Boundaries" for both windows; a batch never completes a booking with no amount, a reported one, or one already confirmed; two concurrent runs complete once; the route returns 404 without the scheduler secret; `reportProblem` twice returns `already`; a report on an auto-completed booking works inside 24 h of `visitConfirmedAt`.
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement** as above. Failures report through `reportError` like `/booking/expire`.
- [ ] **Step 4: Run the new tests and typecheck; expect PASS.**
- [ ] **Step 5:** Leave uncommitted.

### Task 8: Billing and statements

**Files:**

- Modify: `packages/core/src/booking-fees.ts` (+ test), `apps/web/src/lib/statements.ts` (+ `statements.test.ts`, `statement-format.ts`), the admin dispute card `apps/web/src/components/admin/BookingDispute.tsx`

**Interfaces:**

- Changes: `billableAmount` now takes the venue's `amount` first, then the guest's, and never a receipt (`receiptAmount` and `receipt` stay in the database, unread). Remove `receiptInDollars` use from statements.
- Changes: `commissionFor` returns `null` for a booking that has `problemReportedAt` and no `verdict`; statements list such bookings (and `confirmed` ones with no amount, as today's `'no-amount'`) in a separate section, excluded from the total.
- A `verdict: 'venue'` bills the venue's amount; `verdict: 'guest'` bills the amount the team set on the booking (staff may edit `amount`; the dispute card says so). No guest-amount path is added.
- Each statement line shows: reference, visit date, guest as first name and last initial, amount, rate, commission.
- The dispute card shows "The guest reported a problem" for `'guest-reported'`.

- [ ] **Step 1: Write failing tests**: Review Focus "Money" (reported is skipped until a verdict; auto-completed is billed at the owner's amount); a receipt amount present on the row is ignored; the line shows the guest as "Rania H."; the separate section lists reported and no-amount bookings.
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `pnpm --filter @vardenia/core exec vitest run` and `pnpm --filter @vardenia/web exec vitest run src/lib/statements*`; expect PASS.**
- [ ] **Step 5:** Leave uncommitted.

### Task 9: Retire receipts and "Did you go?"

**Files:**

- Delete or disable: `netlify/functions/ask-attendance.mts`, `apps/web/src/app/booking/attendance/route.ts` (the cron entry only), `apps/web/src/app/booking/receipt/**`, `apps/web/src/components/ReceiptPicker.tsx`, `apps/web/src/lib/receipts.ts`, `receipt-reading.ts`, `receipt-text-reader.ts` and their tests, the receipt part of `apps/web/src/app/(frontend)/[locale]/visit/[token]/page.tsx`, the receipt link on the account page and the passport stamp (`receiptToken`)
- Keep: `Receipts` collection and every stored receipt, `bookings.receipt`/`receiptAmount`/`guestAmount` columns, `guestAnswer` and `recordGuestAnswer` (the scan and the no-show link use them), the `/visit/[token]` page's "I did not come / I came" answer only for the no-show link
- Modify: `packages/core/src/attendance.ts` (`shouldAskGuest` and the ask email are no longer called; remove them and `attendance-email.ts` with tests), the Statements tab copy

**Interfaces:**

- No new interfaces. After this task nothing sends "Did you go?" and nothing accepts a receipt; the stored data is untouched (no migration).

- [ ] **Step 1: Write failing tests**: the Netlify schedule file no longer exists; `/booking/receipt` returns 404; the account page and the passport render without receipt links; `/visit/[token]` for a no-show still records "I came".
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Remove** the pieces above. Search for every import first (`grep -rn "receipts'\|ReceiptPicker\|attendance-email\|shouldAskGuest" apps packages`) so nothing is left half-wired. Remove the now-unused locale keys in all 10 locales.
- [ ] **Step 4: Run the whole web and core suites and typecheck; expect only the two known unrelated failures (`palette.test.ts` for `PrintedListing.tsx`'s colour; none in `BookingForm.test.tsx`).**
- [ ] **Step 5:** Leave uncommitted. Add "Added after the report: visit confirmation by QR" to `.superpowers/sdd/2026-12-04-restaurant-booking/FINAL-REPORT.md` listing the open gates: production migration dry run, browser checks (375 px and desktop, en and ar, a real phone scan), native review of all new copy, Netlify schedule for `auto-complete-visits`, Cloudflare WAF allow for `/booking/visit/auto-complete`, and the deferred items (LBP entry, points, no-show wait, owner reversal).

## Self-review

- **Spec coverage:** steps 1-10 map to Tasks 3 (2, 3 gating), 4 (4, 5), 5 (3 screen), 6 (6, no-show email), 7 (8, 9), 8 (10, statements), 9 (retire). Step 7 (reviews) needs no change: `reviewEligibility` already requires `completed` and `guestAnswer !== 'did-not-come'`.
- **Types:** `visitConfirmedAt`, `visitConfirmedBy`, `problemReportedAt` and `amountEnteredAt` are named the same in Tasks 1, 2, 4, 7 and 8. `visitStage`, `shouldAutoComplete`, `canReportProblem` are defined in Task 1 and used in 4, 5, 7.
- **Known gap to confirm:** a booking the owner never enters a bill for stays `confirmed`; today's 7-day statement rule and `'no-amount'` chase handle it unchanged.
