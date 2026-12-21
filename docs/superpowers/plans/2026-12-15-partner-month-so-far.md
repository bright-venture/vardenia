# Partner "This month so far" Implementation Plan

> For agentic workers: use superpowers:executing-plans. Spec: `docs/superpowers/specs/2026-12-15-partner-month-so-far-design.md`.

**Goal:** a read-only estimate of this month's commission on the partner Statements tab.
**Architecture:** a pure function in `apps/web/src/lib/owner-month.ts` (tested), a reader that loads the owner's bookings, and a section in the statements page.
**Tech Stack:** Payload, Next, next-intl, vitest.

## Global Constraints

- No change queries on Supabase; no migration; nothing committed by me.
- Core rules reused, never copied; magazine untouched.

### Task 1: the pure calculation

- Create `src/lib/owner-month.ts` exporting `monthSoFar(rows, terms, now)` returning `{ period, lines, total, awaitingAmount }`.
- Test `src/lib/owner-month.test.ts`: completed with amount 20 at 10% gives one line of 2.00; waived, reported, cancelled, last-month and no-rate give none; an unmarked amount counts in `awaitingAmount`.

### Task 2: the reader

- `ownerMonthSoFar(places)` in the same file: signed-in owner only, access enforced, reads Settings default rate and each venue's commission.

### Task 3: the page and copy

- Section above the table in `statements/page.tsx`; keys `monthSoFar*` in all ten `messages/*.json`; page test updated.
